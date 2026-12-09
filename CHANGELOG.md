# Changelog

All notable changes to Stomp Editor. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/): **major** for changes that break saved files
(library, backups) or drop support for a pedal or firmware, **minor** for new features,
**patch** for fixes.

## [1.3.0] - 2026-12-09

### Added

- Faceplate artwork for all 150 effects: each pedal on the board carries the effect's name
  in its own lettering, with a motif for its sound, printed straight on the pedal.

### Changed

- Pedals on the board are compact stompboxes, close to the proportions of Zoom's FX list
  drawings: LED, knobs, faceplate and footswitch.
- The footswitch badges (Hold, Tap tempo…) are gone from the pedals; the panel and the
  footswitch's tooltip still explain special footswitches. Line Selector's route (Next /
  Out) and the Skipped tag now sit beside the footswitch.

## [1.2.0] - 2026-12-09

### Added

- Pedals on the board can show artwork between the name plate and the footswitch. The
  artwork itself is still being made: until it is added, the pedals look as before.

### Removed

- The generated effect icons from 1.1.0, in the effect library and the effect info. They
  will be replaced by the pedal artwork.

## [1.1.1] - 2026-12-09

### Fixed

- Changing an effect on a real pedal no longer fails now and then with "Header ID … ≠ EDTB
  ID …". The pedal needs about 100 ms to load a new effect; the editor now waits for it
  instead of reading the half-loaded patch.

## [1.1.0] - 2026-12-09

### Added

- Pedal art for every effect: a small original drawing in the effect library and in the
  effect info (tooltip, selected-effect panel, compare view). Each kind of effect has its own
  symbol (echoes for delays, arcs for reverbs, swirls for phasers and so on), and no two of
  the 150 effects look the same.

## [1.0.1] - 2026-12-09

### Fixed

- Tooltips no longer get stuck on screen when you scroll with the mouse wheel, and only one
  tooltip is shown at a time.
- While you drag a pedal, the **Bypass all** button no longer overlaps the "Drop here to
  remove" zone.

## [1.0.0] - 2026-12-09

First release. Tested on an MS-70CDR+ with firmware 1.00.

### Added

- Web MIDI connection to the Zoom MS-70CDR+, with USB hot-plug reconnect and a simulated
  pedal (demo mode, `?demo`) with a clear banner.
- Pedalboard that runs right → left like the pedal: drag-and-drop to add, reorder, replace
  and remove effects, plus keyboard and **← OUT** / **IN →** buttons.
- Live knobs (drag, wheel, arrows, double-click to reset) synced both ways with the pedal,
  patch name and tempo editing, undo/redo.
- Effect library with all 150 effects, tooltips (Zoom's text plus what each effect is
  modelled after) and a side-by-side compare view per category.
- Bypass all (button or **B**), which restores exactly the effects that were on.
- Line Selector shown as a router (Next effect / Output); skipped effects are greyed out.
- Badges and explanations for special footswitch functions: hold, latch/momentary, foot
  trigger, tap tempo.
- Save to the current or another memory, with a prompt before discarding or overwriting.
- Factory reset per memory from the verified factory bank, copying each overwritten patch
  to the library first.
- Backup and restore of all 100 memories (.json or .syx), and a patch library in the
  browser.
- Hosted on GitHub Pages.

[1.3.0]: https://github.com/drmseq/zoom-stomp-editor/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/drmseq/zoom-stomp-editor/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/drmseq/zoom-stomp-editor/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/drmseq/zoom-stomp-editor/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/drmseq/zoom-stomp-editor/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/drmseq/zoom-stomp-editor/releases/tag/v1.0.0
