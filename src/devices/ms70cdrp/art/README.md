# Pedal artwork

One PNG per effect, named `<effect id hex>.png` (see `effects.csv`). The editor picks up every
file in this folder at build time and prints it on the pedal, between the name plate and the
footswitch. Effects without a file show no art.

The image is used as a **mask**: only its transparency matters. It is drawn in translucent
black on the pedal's category colour and darkens with the pedal when bypassed.

## Format

- PNG, **512 × 256 px** (2:1), transparent background.
- Black shapes only (any colour works, but only the alpha channel is used).
- On screen it is about 92 × 48 px, so lines must be bold: about 12–16 px wide at 512 px.
- Keep about 8 % padding on every side and centre the motif.
- No text, letters, numbers, logos or brand marks; no knobs, switches or pedal outlines.
- Original artwork only: do not copy or trace existing pedal graphics (including Zoom's).

## Prompt for an image-generating agent

> Create a set of 150 original illustrations for the effects in the attached `effects.csv`
> (columns: file, effect, category, sound). Each one is printed on the face of a small guitar
> effects pedal in a web app.
>
> For every row, make one PNG named exactly as the `file` column: 512 × 256 px, transparent
> background, solid black shapes only. Style: bold, simple, iconic line art with a consistent
> look across the whole set, like screen-printed graphics on a boutique pedal. Lines about
> 12–16 px thick so the image still reads at 92 × 48 px. Centre the motif with about 8 %
> padding.
>
> Base each motif on the effect's sound and category (for example: echoes or repeating shapes
> for delays, space, rooms or halls for reverbs, waves and swirls for modulation, curves and
> sweeps for filters, squeezed or clamped shapes for dynamics). Make every image clearly
> different from the others, also within a category.
>
> Do not include any text, letters, numbers, logos or brand names, and no knobs, switches or
> pedal outlines. The art must be original: do not copy or imitate graphics of existing
> pedals or manufacturers, even where the `sound` text names a real product.
>
> Deliver all 150 PNGs in one zip, flat (no folders).
