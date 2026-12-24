"""Makes the table's sound effects in web/sound/: paper, wood, metal and drums,
all computed here, with a few notes on plucked strings from the same sound font
as the music. See music.py for what it needs.
"""
import sys

import numpy as np

from music import RATE, SANTUR, SITAR, band, hall, play, save

rng = np.random.default_rng(11)


def silence(seconds):
    return np.zeros((int(seconds * RATE), 2))


def put(base, x, at, gain=1.0, pan=0.0):
    """Adds `x` to `base` at a time, making room if needed."""
    i = int(at * RATE)
    if len(base) < i + len(x):
        base = np.concatenate([base, np.zeros((i + len(x) - len(base), 2))])
    base[i:i + len(x)] += x * gain * np.array([1 - max(0, pan), 1 + min(0, pan)])
    return base


def modes(freqs, decays, gains, seconds):
    """Something struck: a handful of ringing tones, each dying at its own pace."""
    t = np.arange(int(seconds * RATE)) / RATE
    x = sum(g * np.sin(2 * np.pi * f * t + rng.uniform(0, 1)) * np.exp(-t / d) for f, d, g in zip(freqs, decays, gains))
    x *= np.minimum(1, t / 0.0006)
    return np.stack([x, x], 1)


def noise(seconds, low, high, shape):
    n = int(seconds * RATE)
    t = np.linspace(0, 1, n)
    return band(rng.standard_normal((n, 2)), low, high) * shape(t)[:, None]


def wood(pitch=1.0, size=1.0):
    """A wooden block set down on a thick board."""
    x = modes(np.array([190, 412, 905, 1610, 2480]) * pitch, np.array([.05, .032, .018, .011, .007]) * size,
              [1, .8, .5, .3, .16], 0.4)
    return put(x, noise(0.02, 900, 6000, lambda t: (1 - t) ** 3), 0, 0.2)


def coin(pitch=1.0):
    """One silver coin landing on others."""
    f = np.array([2310, 3480, 5120, 6890, 8640, 11200]) * pitch * rng.uniform(.985, 1.015, 6)
    x = modes(f, [.16, .12, .09, .06, .045, .03], [.7, 1, .8, .55, .35, .2], 0.7)
    x += put(silence(.7), modes(f * 1.013, [.11, .09, .06, .04, .03, .02], [.4, .6, .5, .3, .2, .1], .5), .034)[:len(x)]
    return x


def paper(seconds=0.2, low=900, high=6500, peak=0.35):
    return noise(seconds, low, high, lambda t: np.where(t < peak, (t / peak) ** 1.6, ((1 - t) / (1 - peak)) ** 2.2))


def drum(seconds=1.2, pitch=74, tight=1.0):
    """A big frame drum: the pitch falls as the skin settles."""
    t = np.arange(int(seconds * RATE)) / RATE
    f = pitch * (1 + 0.75 * np.exp(-t * 32))
    x = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 5.2 * tight)
    x += .45 * np.sin(2 * np.pi * np.cumsum(f * 1.59) / RATE) * np.exp(-t * 9 * tight)
    x += .25 * np.sin(2 * np.pi * np.cumsum(f * 2.14) / RATE) * np.exp(-t * 13 * tight)
    x = np.stack([x, x], 1)
    return put(x, noise(0.05, 300, 3200, lambda t: (1 - t) ** 4), 0, 0.5)


def slap():
    return put(modes([310, 520, 790], [.05, .035, .02], [1, .7, .5], .3), noise(.05, 900, 5000, lambda t: (1 - t) ** 3), 0, .5)


def strings(notes, program=SANTUR, bpm=120):
    """`notes`: (seconds, MIDI key, seconds, loudness)."""
    k = bpm / 60
    x = play([(a * k, key, b * k, v, 0) for a, key, b, v in notes], program, bpm).astype(float)
    return x / (np.abs(x).max() + 1e-9)


def room(x, seconds=0.7, wet=0.25):
    tail = hall(x, seconds)
    dry = np.zeros_like(tail)
    dry[:len(x)] = x
    return dry + tail * wet * np.abs(x).max() / (np.abs(tail).max() + 1e-9)


D4, A4, D5, EB5, FS5, G5, A5, BB5, D6 = 62, 69, 74, 75, 78, 79, 81, 82, 86


def tap():
    return wood(2.1, .5)


def pick():
    return put(paper(.09, 1500, 7000, .2) * .5, wood(1.7, .5), .03, .5)


def card():
    x = put(silence(.35), paper(.2), 0, .8, -.2)
    return put(x, put(wood(.8, .7), paper(.05, 1200, 7000, .1), 0, .6), .15, .45)


def deal():
    x = silence(.4)
    for i in range(2):
        x = put(x, paper(.11, 1300, 8000, .25), i * .11, .7, .3 * (-1) ** i)
        x = put(x, wood(1.2, .5), i * .11 + .07, .22)
    return x


def coins():
    x = silence(.6)
    for at, p, g in ((0, 1, 1), (.075, 1.09, .7), (.13, .94, .8), (.21, 1.17, .45)):
        x = put(x, coin(p), at, g, rng.uniform(-.4, .4))
    return room(x, .5, .12)


def block():
    return room(put(wood(1, 1.1), wood(1.35, .8), .055, .35), .35, .12)


def cylinder():
    return room(put(wood(1.75, .8), wood(2.0, .6), .05, .3), .3, .1)


def lift():
    return put(paper(.12, 600, 3500, .6) * .5, wood(1.5, .4), 0, .35)


def march():
    x = silence(.3)
    for i in range(3):
        x = put(x, wood(.95 + .06 * i, .8), i * .1, .5 + .2 * i)
    return room(x, .4, .12)


def clash():
    """Battle: drums, then steel."""
    x = put(silence(1), drum(1.1, 68), 0, 1)
    x = put(x, drum(.7, 96, 1.6), .17, .7, .3)
    steel = modes([1870, 2930, 4210, 5640, 7480], [.34, .26, .2, .13, .08], [.8, 1, .7, .5, .4], 1)
    x = put(x, steel, .12, .16, -.3)
    x = put(x, noise(.25, 1800, 9000, lambda t: (1 - t) ** 3), .12, .14)
    return room(x, 1.1, .28)


def blade():
    """Betrayal: a knife leaves its sheath."""
    x = noise(.34, 2600, 9500, lambda t: t ** 2 * (1 - t) ** .4)
    ring = modes([3150, 4720, 6900, 9100], [.4, .3, .2, .12], [1, .8, .5, .3], .9)
    x = put(x * .7, ring, .24, .22)
    return room(put(x, drum(.8, 60, 1.4), .3, .5), .9, .25)


def favor():
    """Another suit is favored."""
    x = strings([(0, D5, .6, .7), (.1, FS5, .6, .7), (.2, A5, .6, .75), (.32, D6, 1.2, .85)])
    return room(x, 1.3, .35)


def pledge():
    """Loyal to a coalition."""
    x = strings([(0, 50, 1.6, .8), (.03, 57, 1.6, .75), (.06, 62, 1.6, .8), (.32, 66, 1.4, .7), (.5, 69, 1.4, .85)], SITAR)
    return room(put(x, drum(1.1, 72), 0, .55), 1.4, .3)


def turn():
    """Your turn."""
    x = strings([(0, A4, .7, .75), (.15, D5, 1.4, .85), (.17, A5, 1.4, .5)])
    return room(x, 1.2, .35)


def gift():
    x = strings([(0, D6, .5, .7), (.07, 90, .5, .7), (.14, 93, .8, .75)])
    return room(put(x * .8, coin(1.2), .02, .25), 1, .35)


def lose():
    x = strings([(0, BB5, .5, .7), (.16, G5, .5, .65), (.34, EB5, .6, .65), (.54, D5, 1.4, .75)])
    return room(put(x, drum(1, 62), 0, .4), 1.3, .35)


def council():
    """A Dominance Check: the drums call everybody."""
    x = silence(2.4)
    for at, p, g in ((0, 64, 1), (.42, 64, .7), (.63, 92, .55), (.84, 64, 1.05)):
        x = put(x, drum(1.3, p), at, g)
    for i in range(6):
        x = put(x, slap(), .42 + i * .07, .08 + .045 * i, .3 * (-1) ** i)
    chord = strings([(0, 38, 3, .8), (.02, 45, 3, .75), (.04, 50, 3, .8), (.06, 57, 3, .7), (.08, 62, 3, .7)], SITAR)
    x = put(x, chord, .84, .6)
    bell = modes([146.8, 293.6, 440, 587, 881, 1246], [1.6, 1.3, 1, .7, .5, .3], [.5, 1, .5, .4, .25, .12], 3)
    return room(put(x, bell, .84, .16), 2.2, .32)


def point():
    x = strings([(0, D6, .4, .8)])
    return room(put(x[:int(.6 * RATE)], coin(.95), 0, .25), .6, .25)


def win():
    """The game is won: a run on the santur over drums."""
    run = [D5, EB5, FS5, G5, A5, BB5, 85, D6, 87, 90]
    x = strings([(i * .085, k, .5, .6 + .03 * i) for i, k in enumerate(run)]
                + [(1.0, 62, 2.6, .8), (1.0, 69, 2.6, .8), (1.0, 74, 2.6, .85), (1.0, 86, 2.6, .9),
                   (1.5, 81, .4, .7), (1.66, 85, .4, .72), (1.82, 86, 2.4, .9)])
    low = strings([(0, 38, 2.6, .85), (.03, 45, 2.6, .8), (.06, 50, 2.6, .8), (.09, 57, 2.6, .75)], SITAR)
    x = put(x, low, 1.0, .7)
    for at, p, g in ((0, 70, .7), (.34, 96, .4), (.51, 96, .45), (.68, 70, .75), (1.0, 62, 1), (1.5, 96, .5), (1.66, 96, .5), (1.82, 62, 1)):
        x = put(x, drum(1.2, p), at, g * .8)
    return room(x, 2.2, .35)


def sheet():
    return paper(.26, 500, 4200, .3) * .7


def no():
    return put(wood(.7, 1), wood(.6, 1), .11, .9)


def clock():
    return wood(2.6, .35)


ALL = (tap, pick, card, deal, coins, block, cylinder, lift, march, clash, blade, favor, pledge, turn, gift, lose,
       council, point, win, sheet, no, clock)
# How loud each should be beside the others, 1 being the loudest.
LEVEL = {"tap": .28, "pick": .34, "card": .55, "deal": .4, "coins": .42, "block": .62, "cylinder": .55, "lift": .4,
         "march": .55, "clash": .95, "blade": .7, "favor": .55, "pledge": .8, "turn": .6, "gift": .5, "lose": .6,
         "council": 1, "point": .5, "win": 1, "sheet": .28, "no": .4, "clock": .3}

if __name__ == "__main__":
    for make in ALL:
        if len(sys.argv) > 1 and make.__name__ not in sys.argv[1:]:
            continue
        x = make()
        loud = np.flatnonzero(np.abs(x).max(1) > np.abs(x).max() * 0.002)
        x = x[: loud[-1] + 1].copy()
        k = min(len(x) // 3, int(.06 * RATE))
        x[-k:] *= np.linspace(1, 0, k)[:, None]
        save(x, make.__name__, "80k", LEVEL[make.__name__])
