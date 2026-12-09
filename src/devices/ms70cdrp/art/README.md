# Pedal faceplates

Each PNG is an original two-tone faceplate for one MS-70CDR+ effect: the effect name in
characterful lettering plus a motif for its sound. The editor supplies the knobs, status
light and footswitch, and draws the plate between the knobs and the footswitch.

Name each file as in `effects.csv` (the eight-digit hexadecimal effect ID).

## Format

- PNG, **640 × 360 px** (16:9 landscape), transparent background.
- Only the alpha channel is used: the editor prints it as dark ink directly on the pedal color, at
  about **128 × 72 px**. Draw in solid black.
- Bold strokes, about 12–16 px at 640 px wide; lettering at least 60 px tall, so the name
  stays readable on screen.
- About 6 % padding on every side.
- No knobs, switches, LEDs or pedal outlines; no brand names or logos.
- Original artwork: do not copy or trace existing pedal graphics (including Zoom's).

`tests/unit/pedal-art.test.ts` checks the file names and the size.

## Prompt

The prompt for an image-generating agent is in [PROMPT.md](PROMPT.md). Give it that file
and `effects.csv`.
