# Credits

**Pax Pamir: Second Edition** by Cole Wehrle, published by Wehrlegig Games LLC.
Art, card text and rules used and adapted under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Fan
project, not affiliated with or endorsed by the publisher.

Wakhan, the automated opponent, was designed by Richard Wilkins.

What we adapted: the card text was typed into a data file, with notes and test
descriptions added. Anything adapted from the game stays under CC BY-NC-SA 4.0
and may not be used commercially. In this repository that is everything in
`data/` and `web/art/`, plus `docs/card-tests.md`, the pictures in
`docs/images/`, `web/shapes.js` and `mac/icon.png`, which joins the back of the
cards and the Afghan eagle. The other icons are made from it.

The table's pictures:

- Board, pieces, dials and the market painting come from the
  [Rally the Troops module](https://github.com/tmpillbox/rtt-pax-pamir), cropped
  and resized. The map's click areas in `web/shapes.js` are from there too.
- The card fronts are the publisher's own, cut at 300 dpi from the second
  edition's [print-and-play files](https://wehrlegig.com/pages/resources).
- The loose icons on the table come from the
  [Pax Pamir card maker](https://github.com/Matthieuhakim/custom-pax-pamir),
  which took them from the same files.

We drew marks on the cylinders and stripes and dots on the blocks, so nobody has
to tell them apart by color.

The music and sound effects in `web/sound/` are original, written for this table
in `scripts/sound/` and under the same MIT license as the code. The music is
played on the FluidR3 GM sound font by Frank Wen (MIT), which is not included.

The fonts in `web/fonts/` are Alegreya Sans and Libre Baskerville, under the SIL
Open Font License in the same folder.

The code is our own, under the MIT license in [LICENSE](LICENSE). It was written
with help from:

- [Arcs Online](https://github.com/farazmsiddiqi/arcs-online) (MIT), whose
  engine design this one follows: a stack of unfinished tasks, choices offered
  by the engine, and conservation checks after every move. The online tables
  follow it too: invitation links, saved seats, turn clocks and the replay.
- The [Rally the Troops module](https://github.com/tmpillbox/rtt-pax-pamir)
  (CC BY-NC-SA 4.0) and the
  [Board Game Arena version](https://github.com/FransBongers/bga-pax-pamir)
  (MIT), used to check card data and compare rulings. Wakhan's 24 cards in
  `data/wakhan.js` were taken from its card list and checked against the
  publisher's print. No program code was
  copied.
