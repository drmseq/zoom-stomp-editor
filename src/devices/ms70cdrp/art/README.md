# Pedal artwork

One PNG per effect, printed on its pedal on the board. The file name is the effect ID in
hexadecimal, as in `../effects.json` (for example `09000081.png` for HD Hall). Effects
without a file show their name instead.

Format: **640 × 360 px** (16:9), transparent background, solid black. The editor uses only
the alpha channel and prints it as dark ink straight on the pedal, at about 128 × 72 px, so
strokes need to be bold (about 12–16 px). No knobs, switches or pedal outlines, no brand
names or logos, and original artwork only.

`tests/unit/pedal-art.test.ts` checks the file names and the size.
