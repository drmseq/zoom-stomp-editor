# CLAUDE.md: notes for agents working on this repo

Browser patch editor for the **Zoom MS-70CDR+** (MS Plus series) over Web MIDI, built with
React + TypeScript + Vite. Start with README.md for user-facing docs and the architecture map.
This file records what was learned the hard way.

## Commands

|                                                                                   |                                                                                           |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run dev`                                                                     | dev server on :5173 (`?demo` = simulated pedal, `?debug` = MIDI log)                      |
| `npm test`                                                                        | unit + integration + component tests (Vitest/jsdom), ~15 s                                |
| `npm run e2e`                                                                     | Playwright/Chromium against `?demo` on :5174                                              |
| `npm run test:hw`                                                                 | **real pedal**, see safety rules below                                                    |
| `npm run lint`, `npm run typecheck`, `npx prettier --check src tests e2e scripts` |                                                                                           |
| `npm run screenshot`                                                              | retake `docs/screenshot.jpg` (README image) from `?demo`; **run after every UI change**   |
| `npm run capture-fixtures`                                                        | READ-ONLY dump of every pedal memory into `tests/fixtures/`                               |
| `npx tsx scripts/build-factory-bank.ts`                                           | fixtures → `src/devices/ms70cdrp/factory-bank.json` (factory presets + demo)              |
| `npx tsx scripts/build-effect-map.ts`                                             | zoom-explorer map → `src/devices/ms70cdrp/effects.json` (needs `reference/zoom-explorer`) |

Node scripts that use top-level await must be `.mts` (tsx otherwise compiles them to CJS).

## Test hardware and project rules

- Developed and tested on an MS-70CDR+ with **firmware 1.00** (identity
  `F0 7E 00 06 02 52 6E 00 26 00 "1.00" F7`). The MIDI port name contains `ZOOM MS Plus Series`.
- **Memory 100 (index 99) is the only memory tests may write**. Back it up
  first and restore it afterwards. Its "USER-001" is Zoom's factory content, not a user
  patch (proven by a factory reset on 2026-11-25).
- **The factory bank** (`src/devices/ms70cdrp/factory-bank.json`, from `tests/fixtures`)
  is verified: after the pedal's own MENU → FACTORY RESET, all 100 memories were identical
  to it, and 001–080 also match Zoom's Patch List PDF. It powers **Factory presets** in the
  UI and the demo pedal. Refresh it with `scripts/build-factory-bank.ts` if new firmware
  ships new presets.
- The UI mirrors the pedal: the **signal chain runs right → left**, with
  stereo IN L/R on the right, OUT L/R on the left, and effect 1 rightmost.
- Never approve the Chrome MIDI permission prompt yourself; ask the user to click Allow.

## Protocol facts (verified on the pedal)

Header `F0 52 00 6E …`. Every outgoing message must pass `isAllowedOutgoing()` in
`src/midi/messages.ts`. Never add firmware mode (`01`), factory reset (`5B`), the file API
(`60 xx`) or `64 20 00 64 xx` structural commands (some freeze the pedal).

- Identity `F0 7E 7F 06 01 F7`. Bank info: `44` → `43 <count 2×7b> <len 2×7b> … <perBank>` = 100 / 848 / 10.
- Edit mode on/off: `50` / `51` → ack `00 00`.
- Read the edit buffer: `64 13` → `64 12 01 <len> <7-bit data> <crc5>`.
- **Upload the edit buffer: `28 <7-bit patch>` (no length, no CRC).** fw 1.00 silently
  IGNORES the `64 12 01 …` form, even though the pedal uses that form for its own dumps.
- Read a slot: `46 00 00 <bank 2×7b> <prog 2×7b>` → `45 00 00 bank prog len data crc5`.
  Write a slot: the same `45 …` message → ack `00 00`.
- Parameter: `64 20 00 <slot> <param> <value 5×7b>`. Param 0 = on/off, 1 = effect ID,
  2+ = knobs. The pedal echoes `64 20 01 …` when it accepts. Knob turns on the pedal arrive
  as `64 20 00`. Tempo is slot `0x64` param `02`. Selected effect is slot `0x64` param `01`.
  Name edits arrive as `64 20 00 5F <idx> <char>`.
- After an effect-ID change (param 1) the pedal needs ~100 ms: reads first show the old effect,
  then a half-written slot (header ID `FFFFFFFF`, does not parse), then the new one. Poll.
- Patch change from the pedal: `64 26 00 00 bank prog`, or CC0/CC32 + PC. `33` asks for the current program.
- CRC5 = CRC-32 of the 8-bit data without the final XOR, split into five 7-bit groups.
- **Dump tail:** a slot dump is always 848 bytes, but only the PTCF chunk (first `length`
  bytes) is the patch. The rest is a RAM buffer holding leftovers of earlier reads, and it
  differs between reads. Compare PTCF chunks. For full-dump comparisons, read memory 078
  (the longest patch, 464 bytes) right before each dump. That makes the tail deterministic
  (see `tests/hw/pedal.test.ts`).
- PTCF/EDTB/PRM2 layout: see the header comment in `src/patch/ptcf.ts`. `parsePatch` keeps
  every unknown byte, so `buildPatch(parsePatch(x))` reproduces all 101 fixtures exactly.
  Patch edits must go through `src/patch/ops.ts`, which keeps the PRM2 bitfields consistent.
- Line Selector is a router, not an effect: its on/off bit means NEXT EFFECT (on) / OUTPUT (off,
  every effect after it is skipped). The pedal cannot bypass it, so Bypass all skips it.
- Limits: max 6 effects; only one BPM (`07000ff0`) and one LineSel (`07000f00`) per patch;
  tempo 40–250. There is no DSP-cost data. The pedal shows PROCESS OVERFLOW itself.

## Hardware test safety rules (`tests/hw`)

Switch to memory 100 **before** touching the edit buffer (the pedal's AUTO SAVE could
otherwise store edits into another memory). Back up memory 100, restore it in `afterAll`
(also on failure), re-select the original memory, and assert 0 rejected messages. Anything
beyond the edit buffer and memory 100 needs the user's explicit OK. The auto-mode classifier
blocks sending non-allowlisted messages to the pedal. Don't work around that; ask.

## Gotchas found while building

- **Synthetic drags:** dnd-kit needs several pointermove events before pointerup. The
  Chrome-extension `left_click_drag` sends one move, and the drag gets stuck. Use
  Playwright `mouse.move(..., { steps })` or dispatch PointerEvents in a loop. Editing files
  mid-drag (HMR) also leaves the drag stuck.
- Drop targets must not move during a drag. Insert gaps have a fixed width. Sorting uses
  `rectSortingStrategy`, because `horizontalListSortingStrategy` assumes left-to-right.
  The scroll container is `flex-row-reverse`, so overflow goes toward the output side.
- A React `stopPropagation()` in a keydown handler also stops native bubbling to `window`.
  Knobs and footswitches stop only non-modifier keys, so Ctrl+S / Ctrl+Z keep working.
- The Knob keeps the latest value in a ref, so bursts of events before a re-render accumulate.
- Tooltips render in a portal and follow their anchor on scroll. Hiding on scroll broke
  keyboard focus in the library.
- Tailwind v4 drops unused `@theme` variables. `theme.css` uses `@theme static` because
  pedal colours are referenced dynamically (`var(--color-fx-<category>)`).
- `window.__zoomDevice`, `window.__editorStore` (always) and `window.__fakePedal` (demo)
  are handles for debugging and tests. In the dev server, dynamic `import('/src/…')` after
  HMR can return a fresh module instance; use the window handles instead.
- In jsdom, RTL cleanup is wired in `tests/setup.ts` (no vitest globals), along with
  ResizeObserver/PointerEvent shims and fake-indexeddb.
- The header's Library / Factory reset / Backup labels collapse to icons below 1536 px. A two-row
  header pushed the library down and broke the e2e drags at 1280 px.
- If the dev server reads a file mid-write it can cache an EMPTY module ("does not provide an
  export named …", blank page). `touch` the file to make Vite re-transform it.
- Footswitch special functions (`src/devices/footswitch.ts`): Hold Delay/Hold Reverb = hold;
  Exciter, Kick Flanger, Loop Roll = latch/momentary via their ON/OFF param; Bomber = TRGGR
  (input/foot); BPM = tap tempo; Line Selector = router. A unit test pins this exact list.
- The USB hot-plug handler (`watchAccess` in `src/state/store.ts`) drops the connection
  when the pedal disappears and reconnects about 1.5 s after it returns.

## Versioning

SemVer in `package.json` (the footer shows it), changes in `CHANGELOG.md` (Keep a Changelog,
without an Unreleased section). Every change to the app that gets committed is released in
the same push: add a dated version section at the top of the changelog plus its compare link
at the bottom, `npm version <x.y.z> --no-git-tag-version`, commit, `git tag -a vX.Y.Z`, push
the commit and the tag. If the UI changed, run `npm run screenshot` and commit
the new `docs/screenshot.jpg` with the release. Patch = fixes, minor = features, major = breaks saved library/backup
files or drops a pedal/firmware.

## Design system

Tailwind v4 tokens live in `src/ui/theme.css` in three tiers: the Tailwind palette, then
semantic tokens (`surface-*`, `ink*`, `line*`, `accent`, `danger`…), then component classes
(`.btn`, `.panel`, `.field`, `.label-caps`). The UI is dark and muted, with one accent
(sky). Colour belongs to the pedals (category colours). Confirmation dialogs appear only
for irreversible pedal writes and for discarding edits; everything else relies on undo.

## Content

Pedal artwork: `src/devices/ms70cdrp/art/<id hex>.png` (format in the
README there; `tests/unit/pedal-art.test.ts` checks names and size).
The tooltip text lives in `src/devices/ms70cdrp/info/*.ts`, one entry per effect ID.
`zoomText` is verbatim from Zoom's FX list. A `modeledAfter` ending in ` *` is our
inference (rendered as "inferred"). `tests/unit/catalog.test.ts` checks that all 150
effects have every field.

## Reference material (not in git)

- `pdf/`: Zoom manual, FX list, patch list and Handy Guitar Lab guide (gitignored, local only).
- `reference/zoom-explorer`: `git clone https://github.com/thammer/zoom-explorer` (MIT).
  `src/ZoomDevice.ts` and `src/ZoomPatch.ts` are the protocol references, and
  `public/zoom-effect-mappings-*.json` are the parameter maps for the other MS+ pedals.
