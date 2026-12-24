"""Renders the table's music to web/sound/. The tunes are our own, written here
as notes, and played by the FluidR3 GM sound font (MIT license).

    apt install fluidsynth fluid-soundfont-gm ffmpeg && pip install numpy
    python3 scripts/sound/music.py

Each tune is a set of voices. A voice is a list of (beat, scale degree or MIDI
note, length, loudness), and is rendered by itself so that it can be mixed.
"""
import os
import random
import struct
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import numpy as np

RATE = 44100
FONT = os.environ.get("FONT", "/usr/share/sounds/sf2/FluidR3_GM.sf2")
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "web", "sound")
SITAR, SANTUR, NYLON, NEY, STRINGS, HARP, CELLO = 104, 15, 24, 77, 48, 46, 42
DRUMS = -1

BHAIRAVI = [0, 1, 3, 5, 7, 8, 10]
HIJAZ = [0, 1, 4, 5, 7, 8, 10]
PAHARI = [0, 2, 4, 5, 7, 9, 10]
KAFI = [0, 2, 3, 5, 7, 9, 10]


def pitch(root, scale, degree):
    octave, step = divmod(degree, len(scale))
    return root + 12 * octave + scale[step]


# ---------------------------------------------------------------- MIDI

def varlen(n):
    out = [n & 127]
    while n := n >> 7:
        out.insert(0, n & 127 | 128)
    return bytes(out)


def midi(path, notes, program, bpm):
    """`notes`: (beat, key, beats, loudness 0..1, slide from this many semitones)."""
    ticks = 480
    channel = 9 if program == DRUMS else 0
    events = []
    for beat, key, length, loud, slide in notes:
        at = max(0, round(beat * ticks))
        end = at + max(20, round(length * ticks))
        events.append((at, 2, bytes([0x90 | channel, key, max(1, min(127, round(loud * 127)))])))
        events.append((end, 0, bytes([0x80 | channel, key, 0])))
        if slide:
            for i in range(9):
                bend = round(8192 + 8191 * slide / 2 * (1 - i / 8) ** 2)
                bend = max(0, min(16383, bend))
                events.append((at + i * 12, 1, bytes([0xE0 | channel, bend & 127, bend >> 7])))
    events.sort(key=lambda e: e[:2])
    track = b"\0\xff\x51\x03" + struct.pack(">I", round(60e6 / bpm))[1:]
    if program != DRUMS:
        track += bytes([0, 0xC0 | channel, program])
    now = 0
    for at, _, data in events:
        track += varlen(at - now) + data
        now = at
    track += b"\x83\x00\xff\x2f\0"
    with open(path, "wb") as f:
        f.write(b"MThd" + struct.pack(">IHHH", 6, 0, 1, ticks))
        f.write(b"MTrk" + struct.pack(">I", len(track)) + track)


def play(notes, program, bpm):
    """One voice as stereo samples."""
    with tempfile.TemporaryDirectory() as tmp:
        midi(f"{tmp}/v.mid", notes, program, bpm)
        subprocess.run(
            ["fluidsynth", "-ni", "-q", "-g", "0.5", "-R", "0", "-C", "0", "-r", str(RATE),
             "-O", "float", "-T", "raw", "-F", f"{tmp}/v.raw", FONT, f"{tmp}/v.mid"],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return np.fromfile(f"{tmp}/v.raw", dtype="<f4").reshape(-1, 2).astype(np.float32)


# ---------------------------------------------------------------- Mixing

def band(x, low=None, high=None):
    """Gentle filters, done in the frequency domain."""
    n = len(x)
    size = 1 << (n - 1).bit_length()
    f = np.fft.rfftfreq(size, 1 / RATE)
    gain = np.ones_like(f)
    if low:
        gain *= 1 / np.sqrt(1 + (low / np.maximum(f, 1)) ** 4)
    if high:
        gain *= 1 / np.sqrt(1 + (f / high) ** 4)
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c], size) * gain, size)[:n] for c in (0, 1)], 1)


def hall(x, seconds, seed=3):
    """A warm room: decaying noise whose treble dies first."""
    rng = np.random.default_rng(seed)
    n = int(seconds * 1.3 * RATE)
    t = np.arange(n) / RATE
    noise = rng.standard_normal((n, 2))
    bright = band(noise, 900, 5200) * np.exp(-t * 6.9 / (seconds * 0.55))[:, None]
    warm = band(noise, 180, 1300) * np.exp(-t * 6.9 / seconds)[:, None]
    ir = bright * 0.7 + warm
    ir *= np.minimum(1, t / 0.018)[:, None]
    ir /= np.sqrt((ir ** 2).sum(0))
    size = 1 << (len(x) + n - 1).bit_length()
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c], size) * np.fft.rfft(ir[:, c], size), size)[: len(x) + n]
                     for c in (0, 1)], 1)


def mix(voices, bpm, room, name, end):
    """`voices`: name -> (notes, program, gain, pan -1..1, reverb, low, high)."""
    with ThreadPoolExecutor(4) as pool:
        played = list(pool.map(lambda v: play(v[0], v[1], bpm), voices.values()))
    n = int((end * 60 / bpm + 5) * RATE)
    dry, wet = np.zeros((n, 2)), np.zeros((n, 2))
    for (_, _, gain, pan, send, low, high), sound in zip(voices.values(), played):
        x = np.zeros((n, 2))
        m = min(n, len(sound))
        x[:m] = sound[:m]
        x = band(x, low, high)
        peak = np.sqrt(np.mean(x[np.abs(x).sum(1) > 1e-4] ** 2)) + 1e-9
        x *= gain * 0.1 / peak
        x *= np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.41
        dry += x
        wet += x * send
    out = dry + hall(wet, room)[:n]
    fade = np.ones(n)
    k = int(3.5 * RATE)
    fade[-k:] = np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    save(out * fade[:, None], name, "96k")


def save(x, name, rate, level=1.0):
    os.makedirs(OUT, exist_ok=True)
    x = np.tanh(x / np.abs(x).max() * 1.15)
    x = (x / np.abs(x).max() * 0.89 * level).astype("<f4")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-",
         "-codec:a", "libmp3lame", "-b:a", rate, "-map_metadata", "-1", os.path.join(OUT, f"{name}.mp3")],
        input=x.tobytes(), check=True)
    print(name, f"{len(x) / RATE:.1f}s")


# ---------------------------------------------------------------- Writing tunes

class Hand:
    """Turns written phrases into notes, a little uneven, as a player would."""

    def __init__(self, root, scale, seed):
        self.root, self.scale = root, scale
        self.rng = random.Random(seed)
        self.notes = []

    def add(self, beat, degree, length, loud=0.6, slide=0, loose=0.012):
        self.notes.append((beat + self.rng.gauss(0, loose), pitch(self.root, self.scale, degree), length,
                           loud * self.rng.uniform(0.9, 1.08), slide))

    def line(self, beat, phrase, loud=0.6, up=0, ring=1.0, graces=True):
        """`phrase`: words like `4:1` (degree:beats), `-:1` (rest), `4~:1` (slid
        into from below), `4*:1` (with a grace note), `4!:1` (tremolo)."""
        for word in phrase.split():
            step, beats = word.split(":")
            beats = float(beats)
            if step != "-":
                mark = step[-1] if step[-1] in "~*!" else ""
                degree = int(step.rstrip("~*!")) + up
                accent = loud * (1.08 if beats >= 1 else 0.94)
                if mark == "*" and graces:
                    self.add(beat - 0.11, degree + 1, 0.1, accent * 0.7, loose=0.004)
                if mark == "!":
                    k = max(2, round(beats * 6))
                    for i in range(k):
                        swell = 0.55 + 0.45 * np.sin(np.pi * (i + 0.5) / k)
                        self.add(beat + i * beats / k, degree, beats / k * 1.4, accent * swell * 0.85, loose=0.006)
                else:
                    self.add(beat, degree, beats * ring, accent, slide=-1 if mark == "~" else 0)
            beat += beats
        return beat


def under(phrase, scale, roots, tones=(0, 4)):
    """The chord for a bar: the first of `roots` that rubs least against its long notes."""
    held = [w.split(":") for w in phrase.split()]
    held = [(int(d.rstrip("~*!")), float(b)) for d, b in held if d != "-" and float(b) >= 1]

    def rub(r):
        chord = {pitch(0, scale, r + d) % 12 for d in tones}
        return sum(b for d, b in held if any((pitch(0, scale, d) - c) % 12 in (1, 11) for c in chord))

    return min(roots, key=rub)


def caravan():
    """A slow evening tune: lute and flute take turns over a drone."""
    bpm, root = 63, 50
    lute, ney, drone, pad, harp = (Hand(root, BHAIRAVI, s) for s in range(5))
    a1 = "4*:1.5 3:.5 4:1 5:1 | 4~:2 3:.5 2:.5 1:1 | 2*:1.5 1:.5 0:2 | -:4"
    a2 = "0:.5 2:.5 3:1 4~:2 | 6*:1 5:.5 4:.5 5~:2 | 4:.5 3:.5 2:1 3*:1 2:.5 1:.5 | 0!:3 -:1"
    b1 = "7~:3 6:.5 7:.5 | 8*:1 7:.5 6:.5 5~:2 | 6:1 5:.5 4:.5 5*:1 4:1 | 4!:3 -:1"
    b2 = "4:.5 5:.5 6:1 7~:2 | 9*:.5 8:.5 7:1 6:1 5:1 | 4~:1.5 5:.5 4:.5 3:.5 2:1 | 1*:1 0:2 -:1"
    c1 = "2:1 3:.5 4:.5 3~:2 | 2:.5 1:.5 2:1 0:2 | -1:.5 0:.5 1:1 2*:1 1:1 | 0!:3 -:1"
    say = lambda hand, at, tune, **k: hand.line(at, tune.replace("|", ""), **k)
    order = [(lute, a1), (lute, a2), (ney, a1), (lute, b1), (ney, b2), (lute, c1), (ney, a2),
             (lute, b1), (lute, b2), (ney, c1), (lute, a1), (lute, c1)]
    at = 8
    for i, (hand, tune) in enumerate(order):
        if hand is ney:
            say(ney, at, tune.replace("!", "~"), loud=0.62, up=7, ring=1.04)
            # The lute keeps the beat under the flute.
            for bar in range(4):
                for k, d in enumerate([0, 4, 7, 4]):
                    lute.add(at + bar * 4 + k, d, 1.6, 0.34)
        else:
            say(lute, at, tune, loud=0.66, up=0 if i % 3 else 7 if i > 6 else 0, ring=1.5)
        at += 16
    end = at + 6
    lute.add(at, 0, 4, 0.5)
    lute.add(at + 0.06, 4, 4, 0.42)
    lute.add(at + 0.12, 7, 5, 0.42)
    for bar in range(int(at // 4) + 1):
        for k, (d, v) in enumerate([(-7, .5), (-3, .36), (0, .4), (0, .32)]):
            drone.add(bar * 4 + k, d, 3.2, v, loose=0.03)
    chords = [(-7, -3, 0), (-7, -3, 0), (-2, 0, 2), (-7, -3, 0), (-4, -2, 0), (-7, -3, 2), (-2, 0, 2), (-7, -3, 0)]
    for i in range(int(at // 8)):
        chord = chords[(i - 1) % 8]  # the tune starts after one bar pair
        for d in chord:
            pad.add(i * 8, d, 8.3, 0.42)
        for k, d in enumerate(chord):
            if i > 3:
                harp.add(i * 8 + 4 + k * 0.5, d + 7, 3, 0.4)
    mix({
        "lute": (lute.notes, SITAR, 1.0, -0.15, 0.4, 90, 5200),
        "ney": (ney.notes, NEY, 0.62, 0.25, 0.6, 250, 4200),
        "drone": (drone.notes, SITAR, 0.34, 0.1, 0.5, 60, 2600),
        "pad": (pad.notes, STRINGS, 0.4, 0, 0.6, 110, 1900),
        "harp": (harp.notes, HARP, 0.3, 0.45, 0.6, 150, 4500),
    }, bpm, 3.2, "caravan", end)


def bazaar():
    """The market by day, in seven: three, two and two."""
    bpm, root = 104, 50  # a beat is an eighth note pair; bars are 3.5 beats
    bar = 3.5
    lute, santur, bass, pad = (Hand(root, HIJAZ, s) for s in range(10, 14))
    drum = Hand(0, list(range(12)), 15)
    a = ["4:1 3:.5 4:.5 5:.5 4:.5 3:.5", "2*:1.5 3:.5 2:.5 1:1", "2:1 1:.5 2:.5 3:.5 2:.5 1:.5", "0:1.5 0:1 -:1"]
    a_end = ["4:1 3:.5 4:.5 5:.5 4:.5 3:.5", "2*:1.5 3:.5 2:.5 1:1", "1:.5 2:.5 3:.5 2:.5 1:.5 2:.5 1:.5", "0!:2.5 -:1"]
    b = ["7:1.5 7:.5 8:.5 7:1", "6*:1 5:.5 6:.5 7:.5 6:.5 5:.5", "4:1 5:.5 6:.5 5:.5 4:.5 3:.5", "4!:2.5 -:1"]
    b_end = ["7:1 8:.5 9:.5 8:.5 7:.5 6:.5", "5*:1.5 6:.5 5:.5 4:1", "3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5", "0!:2.5 -:1"]
    c = ["0:.5 2:.5 4:.5 5:1 4:1", "5:.5 4:.5 3:.5 4:1 2:1", "3:.5 2:.5 1:.5 2:1 1:1", "0:1.5 -1:1 0:1"]
    plan = [None, ("s", c), ("l", a), ("l", a_end), ("s", c), ("l", b), ("l", b_end), ("both", a), ("s", b), ("l", c),
            ("l", b), ("both", b_end), ("s", a), ("both", a_end), None]
    roots = [0, 0, 1, 0, 0, 3, 1, 0]
    at = 0
    for part, step in enumerate(plan):
        for i in range(4):
            t = at + i * bar
            r = roots[(part % 2) * 4 + i]
            if step:
                r = under(step[1][i], HIJAZ, [r, 0, 3, 1])
            if step:
                who, tune = step
                if who in ("l", "both"):
                    lute.line(t, tune[i], loud=0.68, ring=1.3)
                if who in ("s", "both"):
                    santur.line(t, tune[i], loud=0.5, up=7, ring=1.2, graces=False)
            if not step or step[0] == "l":
                for k, d in enumerate([0, 4, 7, 4, 7, 2, 4]):
                    santur.add(t + k * 0.5, d + r, 0.8, 0.3 if k else 0.4)
            bass.add(t, r - 7, 1.5, 0.62)
            bass.add(t + 1.5, r - 3, 0.9, 0.46)
            bass.add(t + 2.5, r - 7, 0.9, 0.5)
            for d in (0, 4):
                pad.add(t, r + d, bar * 1.05, 0.36)
            quiet = 0.7 if part in (0, 14) or step and step[0] == "s" else 1
            low, high, slap, shake = 64, 63, 62, 70  # low and open conga, mute, maraca
            for k, key, v in [(0, low, .72), (1, high, .4), (1.5, high, .6), (2, slap, .3), (2.5, high, .55), (3, slap, .36)]:
                drum.notes.append((t + k + drum.rng.gauss(0, .008), key, .4, v * quiet * drum.rng.uniform(.88, 1.06), 0))
            if part > 1 and quiet == 1:
                for k in range(7):
                    drum.notes.append((t + k * .5 + drum.rng.gauss(0, .006), shake, .2, (.34 if k in (0, 3, 5) else .2), 0))
            if i == 3 and part % 2:
                for k in range(3):
                    drum.notes.append((t + 2.75 + k * .25, high, .2, .34 + k * .1, 0))
        at += 4 * bar
    for hand, d in ((lute, 0), (lute, 7), (santur, 14), (bass, -7)):
        hand.add(at, d, 4, 0.55)
    drum.notes.append((at, 64, 1, .7, 0))
    mix({
        "lute": (lute.notes, NYLON, 1.0, -0.2, 0.3, 90, 6000),
        "twang": (lute.notes, SITAR, 0.32, -0.1, 0.4, 300, 5200),
        "santur": (santur.notes, SANTUR, 0.55, 0.35, 0.45, 220, 5600),
        "bass": (bass.notes, NYLON, 0.62, 0, 0.18, 45, 1500),
        "pad": (pad.notes, STRINGS, 0.26, 0, 0.5, 140, 1700),
        "drum": (drum.notes, DRUMS, 0.6, 0.1, 0.24, 60, 5000),
    }, bpm, 1.9, "bazaar", at + 4)


def mountains():
    """A calm tune for long thoughts: santur over held strings."""
    bpm, root = 72, 48
    santur, lute, cello, pad = (Hand(root, PAHARI, s) for s in range(20, 24))
    a = "4:1 5:.5 7:.5 9~:1 7:1 | 8*:1.5 7:.5 5:1 -:1 | 4:1 5:.5 4:.5 2:1 1:1 | 2!:2 -:2"
    b = "9:1 11:.5 9:.5 8:1 7:1 | 9*:1 7:.5 5:.5 7:2 | 5:.5 7:.5 5:.5 4:.5 2:1 4:1 | 0!:3 -:1"
    c = "7:1.5 5:.5 4:1 2:1 | 4*:1 2:.5 1:.5 0:2 | 1:.5 2:.5 4:1 5:1 4:1 | 2:1 1:1 0:2"
    chords = [(0, 4, 9), (3, 7, 12), (4, 8, 11), (0, 4, 9), (5, 9, 14), (3, 7, 12), (4, 8, 13), (0, 4, 9)]
    plan = [None, ("s", a), ("s", b), ("l", a), ("l", c), ("s", c), ("s", b), ("l", b), ("l", c), ("s", a), ("s", c)]
    at = 0
    for part, step in enumerate(plan):
        if step:
            who, tune = step
            hand = santur if who == "s" else lute
            hand.line(at, tune.replace("|", ""), loud=0.58, up=7 if who == "s" else 0, ring=1.6)
        for i in range(4):
            chord = chords[(part % 2) * 4 + i]
            t = at + i * 4
            for d in chord:
                pad.add(t, d - 7, 4.2, 0.4)
            cello.add(t, chord[0] - 7, 4.1, 0.5)
            under = lute if not step or step[0] == "s" else santur
            for k, j in enumerate([0, 1, 2, 1, 2, 1, 0, 1]):
                under.add(t + k * 0.5, chord[j], 1.6, 0.3 if k else 0.38)
        at += 16
    for k, d in enumerate((-7, 0, 4, 7, 9)):
        lute.add(at + k * 0.09, d, 6, 0.45)
    mix({
        "santur": (santur.notes, SANTUR, 0.7, 0.25, 0.55, 180, 5200),
        "lute": (lute.notes, NYLON, 0.85, -0.25, 0.4, 90, 5200),
        "cello": (cello.notes, CELLO, 0.36, 0.05, 0.4, 60, 1800),
        "pad": (pad.notes, STRINGS, 0.42, 0, 0.6, 130, 2100),
    }, bpm, 2.8, "mountains", at + 6)


def garden():
    """An afternoon in a walled garden: harp and flute, in a slow six."""
    bpm, root = 84, 53
    ney, harp, santur, cello, pad = (Hand(root, KAFI, s) for s in range(30, 35))
    a = ["4:2 5:1 4:2 2:1", "3*:2 2:1 1:3", "2:1 3:1 4:1 6~:2 5:1", "4:4 -:2"]
    a_end = ["4:2 5:1 4:2 2:1", "3*:2 2:1 1:2 0:1", "-1:1 0:1 1:1 2~:2 1:1", "0:4 -:2"]
    b = ["7~:3 6:2 5:1", "6*:2 5:1 4:3", "5:1 4:1 3:1 4~:2 2:1", "3:2 2:1 1:2 -:1"]
    c = ["0:1 2:1 4:1 7:2 6:1", "5:1 4:1 5:1 4:3", "3:1 2:1 3:1 5~:2 4:1", "2:2 1:1 0:2 -:1"]
    plan = [None, ("n", a), ("n", a_end), ("s", c), ("n", b), ("n", a_end), None, ("s", a), ("s", b), ("both", c),
            ("n", b), ("both", a_end), None]
    roots = [0, 3, 2, 0, 0, 6, 3, 0]
    at = 0
    for part, step in enumerate(plan):
        for i in range(4):
            t = at + i * 6
            r = roots[(part % 2) * 4 + i]
            if step:
                who, tune = step
                r = under(tune[i], KAFI, [r, 0, 3, 6, 2], (0, 2, 4))
                if who in ("n", "both"):
                    ney.line(t, tune[i], loud=0.58, up=7, ring=1.03)
                if who in ("s", "both"):
                    santur.line(t, tune[i], loud=0.52, up=7, ring=1.7, graces=who == "s")
            for k, d in enumerate([-7, -3, 0, 2, 0, -3] if i % 2 else [-7, -3, 0, 4, 2, 0]):
                harp.add(t + k, r + d, 2.6, 0.44 if k % 3 == 0 else 0.34, loose=0.02)
            cello.add(t, r - 7, 6.2, 0.45)
            for d in (0, 2, 4):
                pad.add(t, r + d - 7, 6.3, 0.36)
        at += 24
    for k, d in enumerate((-7, -3, 0, 2, 4, 7)):
        harp.add(at + k * 0.14, d, 7, 0.45)
    mix({
        "ney": (ney.notes, NEY, 0.7, 0.1, 0.55, 250, 4300),
        "harp": (harp.notes, HARP, 0.8, -0.25, 0.45, 70, 5200),
        "santur": (santur.notes, SANTUR, 0.55, 0.35, 0.5, 200, 5200),
        "cello": (cello.notes, CELLO, 0.32, -0.05, 0.4, 60, 1700),
        "pad": (pad.notes, STRINGS, 0.34, 0, 0.6, 130, 1900),
    }, bpm, 2.9, "garden", at + 7)


def campfire():
    """Night on the road: a plucked tune over a soft frame drum."""
    bpm, root = 76, 45
    lute, second, bass, pad = (Hand(root, BHAIRAVI, s) for s in range(40, 44))
    drum = Hand(0, list(range(12)), 44)
    a = ["7:1 9:.5 8:.5 7:1 6:1", "7*:1.5 6:.5 4:2", "5:.5 6:.5 7:1 6*:1 5:.5 4:.5", "4!:3 -:1"]
    a_end = ["7:1 9:.5 8:.5 7:1 6:1", "7*:1.5 6:.5 4:2", "3:.5 4:.5 5:1 4*:1 3:.5 2:.5", "0!:3 -:1"]
    b = ["11~:2 10:.5 9:.5 10:1", "9*:1.5 8:.5 7:2", "9:.5 8:.5 7:.5 6:.5 7:1 5:1", "4!:3 -:1"]
    c = ["4:.5 5:.5 4:1 2:.5 3:.5 4:1", "3*:1 2:.5 1:.5 2:2", "2:.5 3:.5 4:.5 5:.5 4:1 3:1", "2:1 1:1 0:2"]
    plan = [None, ("l", a), ("l", a_end), ("s", c), ("l", b), ("l", a_end), ("s", c), ("both", a), ("l", b),
            ("s", b), ("both", a_end), None]
    roots = [0, 0, 3, 0, 2, 0, 5, 0]
    at = 0
    for part, step in enumerate(plan):
        for i in range(4):
            t = at + i * 4
            r = roots[(part % 2) * 4 + i]
            if step:
                who, tune = step
                r = under(tune[i], BHAIRAVI, [r, 0, 3, 2, 5])
                if who in ("l", "both"):
                    lute.line(t, tune[i], loud=0.64, ring=1.5)
                if who in ("s", "both"):
                    second.line(t, tune[i], loud=0.5, up=7 if who == "s" else 0, ring=1.5, graces=who == "s")
            if not step or step[0] == "l":
                for k, d in enumerate([0, 4, 7, 9, 7, 4, 7, 4]):
                    second.add(t + k * 0.5, r + d, 1.2, 0.28 if k else 0.38)
            bass.add(t, r, 2.2, 0.55)
            bass.add(t + 2.5, r + 4 if i % 2 else r, 1.3, 0.42)
            for d in (0, 4, 7):
                pad.add(t, r + d, 4.2, 0.36)
            for k, key, v in [(0, 64, .55), (1.5, 63, .3), (2, 64, .4), (3, 63, .34), (3.5, 62, .22)]:
                drum.notes.append((t + k + drum.rng.gauss(0, .01), key, .4, v * drum.rng.uniform(.85, 1.08), 0))
        at += 16
    for hand, d in ((lute, 0), (lute, 4), (second, 7), (bass, 0)):
        hand.add(at, d, 5, 0.5)
    mix({
        "lute": (lute.notes, NYLON, 1.0, -0.15, 0.4, 80, 5600),
        "twang": (lute.notes, SITAR, 0.24, -0.05, 0.45, 300, 4800),
        "second": (second.notes, SANTUR, 0.5, 0.35, 0.5, 200, 5000),
        "bass": (bass.notes, NYLON, 0.55, 0, 0.2, 45, 1400),
        "pad": (pad.notes, STRINGS, 0.3, 0, 0.6, 130, 1700),
        "drum": (drum.notes, DRUMS, 0.4, 0.1, 0.35, 60, 3800),
    }, bpm, 2.4, "campfire", at + 5)


if __name__ == "__main__":
    tunes = {f.__name__: f for f in (caravan, bazaar, mountains, garden, campfire)}
    for name in sys.argv[1:] or tunes:
        tunes[name]()
