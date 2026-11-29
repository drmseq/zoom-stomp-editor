# Stomp Editor: browser patch editor for the Zoom MS-70CDR+

Edit your Zoom MS-70CDR+ patches in the browser. Every knob turn, bypass, effect change,
drag-and-drop and rename is sent to the pedal straight away over USB MIDI. You can also read,
save, back up and restore all 100 patch memories. Hover any effect to see the real pedal it
models, what it sounds like, where it fits and why to pick it over its siblings.

![layout: patch list · pedalboard + parameters · effect library](docs/screenshot.jpg)

## Use it online

**https://drmseq.github.io/zoom-stomp-editor/**. Open it in desktop Chrome or Edge, plug in the
pedal with USB and click **Connect pedal**. You don't need to install anything. No pedal at hand?
Try the **[demo](https://drmseq.github.io/zoom-stomp-editor/?demo)**. Every push to `master`
redeploys the site (`.github/workflows/pages.yml`).

## Run it locally

```bash
npm install
npm run dev          # http://localhost:5173
```

1. Connect the pedal with USB. Close Handy Guitar Lab and any other editor first.
2. Open http://localhost:5173 in **Chrome or Edge** (desktop) and click **Connect pedal**.
3. Allow **MIDI devices + SysEx** when the browser asks.

No pedal? Open http://localhost:5173/?demo. It runs a simulated MS-70CDR+ loaded with the
factory patch set and uses the same code path as the real pedal. Add `?debug` to open the
MIDI log.

### Browser support

| Browser                                 | Status                                                         |
| --------------------------------------- | -------------------------------------------------------------- |
| Chrome / Edge / Brave / Opera (desktop) | ✅ Web MIDI with SysEx                                         |
| Firefox                                 | ⚠️ Web MIDI is gated behind a site-permission add-on; untested |
| Safari / iOS                            | ❌ no Web MIDI                                                 |

Web MIDI needs a secure context: `localhost` or HTTPS. `npm run build` produces a static
site in `dist/` that you can host on any HTTPS server.

### Firmware

This was developed and verified on firmware **1.00**. zoom-explorer reports the same protocol
on 1.10/1.20. Zoom's firmware updates (from zoomcorp.com) are optional, but they fix bugs
and add effects. New effects will show as "Unknown" until `effects.json` is regenerated
(see _Adding a pedal or new effects_).

## Using it

| You want to…            | Do this                                                                                                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change a parameter      | Drag a knob up/down (Shift = fine), use the mouse wheel or arrow keys on a focused knob, or double-click to reset                                                                                                                                                                                  |
| Bypass an effect        | Click its footswitch, or **On/Bypassed** in the parameter panel. Line Selector can't be bypassed: its switch picks **Next effect** or **Output**, and the effects it skips are greyed out                                                                                                          |
| Bypass the whole chain  | **Bypass all** (top right of the pedalboard) or **B**. Press again to bring back exactly the effects that were on                                                                                                                                                                                  |
| Add an effect           | Drag it from the library into a **+** gap in the chain, or press its **+** (inserts after the selected pedal)                                                                                                                                                                                      |
| Change an effect's type | Drag a library effect **onto** a pedal                                                                                                                                                                                                                                                             |
| Reorder                 | Drag a pedal; or select it and use **← OUT** / **IN →** in the panel; or focus it, press Space, use the arrows, press Space again                                                                                                                                                                  |
| Remove                  | Drag a pedal to **Drop here to remove**, press Delete on a focused pedal, or use 🗑                                                                                                                                                                                                                 |
| Special footswitch      | A badge on the pedal (**Hold**, **Momentary**, **Foot trigger**, **Tap tempo**…) shows when the pedal's footswitch does more than on/off; the panel explains it and highlights the setting that controls it                                                                                        |
| Undo / redo             | Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y). Covers knob moves, structure, name and tempo                                                                                                                                                                                                                       |
| Save                    | Ctrl+S or **Save** stores it in the current memory. **▾** saves to another memory (asks before overwriting)                                                                                                                                                                                        |
| Switch patch            | Click it in the patch list. If you have unsaved edits, it asks whether to discard or save them first                                                                                                                                                                                               |
| Compare effects         | **Compare …** in the library shows every algorithm of a category side by side                                                                                                                                                                                                                      |
| Reset to factory        | **Factory reset** lists every memory as _Factory_ or _Changed_ (changed ones also get a small ring in the patch list). Tick the memories to reset and restore. Only those are rewritten; your settings and other memories are untouched, and each overwritten patch is copied to the library first |
| Back up / restore       | **Backup** downloads all 100 memories (.json or .syx); restore lets you pick which patches go into which memories                                                                                                                                                                                  |
| Keep extra patches      | **Library** stores patches in the browser (IndexedDB). Overwritten memories are auto-saved there before every restore                                                                                                                                                                              |

Things to know:

- The chain is drawn **right → left**, like on the pedal: stereo **IN L/R** on the right, **OUT L/R** on the left, so effect 1 is the rightmost pedal.
- The pedal holds at most **6 effects** per patch, and only **one BPM** and **one Line
  Selector** module. The UI enforces both.
- If the pedal shows **PROCESS OVERFLOW**, the combination needs more DSP than the pedal has
  and some effects are bypassed. Swap one of them for a lighter one. The editor does not
  predict DSP load (see _Limitations_).
- If the pedal's **AUTO SAVE** is on, the pedal itself stores edits in the current memory.

## Tests

| Command                              | What it runs                                                                                                                                                                                                                         | Needs the pedal? |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| `npm test`                           | Unit, integration and component tests (Vitest + jsdom): protocol bytes, PTCF round trip of all 101 captured patches, patch operations, effect catalog and tooltip coverage, device layer against a simulated pedal, React components | no               |
| `npm run e2e`                        | Playwright in Chromium against `?demo`: connect, knobs, bypass, drag-and-drop add / replace / reorder / delete, undo, save, backup, restore, tooltips                                                                                | no               |
| `npm run test:hw`                    | Hardware-in-the-loop on a real MS-70CDR+ over USB (Node + JZZ)                                                                                                                                                                       | **yes**          |
| `npm run lint` / `npm run typecheck` | ESLint, TypeScript                                                                                                                                                                                                                   | no               |

`npm run test:hw` only writes to the **edit buffer** and **memory 100**. Before touching the
edit buffer it switches to memory 100, so the pedal's AUTO SAVE can't change any other
memory. It backs up memory 100 first, restores it at the end (also on failure), verifies the
restore, and re-selects the memory you were on.

`npm run capture-fixtures` re-reads every memory from the pedal into `tests/fixtures/`. It
only reads. `npx tsx scripts/build-factory-bank.ts` turns the fixtures into the factory bank
(`src/devices/ms70cdrp/factory-bank.json`), which the Factory presets feature and the demo
use. The current bank was verified against a pedal that had just done its own FACTORY RESET
(fw 1.00, Preset Ver. 1.00).

A manual acceptance checklist for the real pedal is in [docs/acceptance.md](docs/acceptance.md).

## Architecture

```
src/
  midi/
    sysex.ts        7↔8-bit packing, CRC-32, the 5-byte patch CRC
    messages.ts     builders + parsers for every message, and the outgoing ALLOWLIST
    transport.ts    MidiTransport interface, Web MIDI implementation, port discovery
    ZoomDevice.ts   connect/identify, request/response with timeouts, serialized exchanges,
                    per-parameter throttling (last value always sent), pedal → app events
  patch/
    ptcf.ts         PTCF patch format: byte-exact parse/build, name/tempo/volume/PRM2 fields
    ops.ts          pure patch operations (add/remove/move/replace/param/rename/tempo)
  devices/
    types.ts        DeviceProfile, EffectDef, ParamDef, EffectInfo
    registry.ts     identity reply → profile
    catalog.ts      categories, colours, value formatting
    ms70cdrp/       profile.ts, effects.json (150 effects), effect-info.ts + info/* (tooltips)
  state/store.ts    zustand store: model ↔ pedal sync, undo/redo, save, backup/restore
  library/          backup formats (.json/.syx) and the IndexedDB library
  testing/          FakeZoomPedal (simulated pedal) and demo mode
  ui/               React components, design tokens (theme.css), drag-and-drop helpers
```

**How edits reach the pedal.** Every edit is applied to an in-memory model of the patch.
`store.ts` then picks the lightest message that does the job:

| Edit                                          | Message                                                                                                     |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Knob / bypass                                 | `F0 52 00 6E 64 20 00 <slot> <param> <value as 5×7 bits> F7`. Param 0 = on/off, 1 = effect type, 2+ = knobs |
| Effect type                                   | the same message with param 1, then the patch is read back                                                  |
| Tempo                                         | `64 20 00 64 02 <bpm>`                                                                                      |
| Add / remove / reorder / rename / undo / load | the whole patch is uploaded to the edit buffer (`28 <7-bit patch>`) and read back to verify                 |
| Save                                          | `45 00 00 <bank> <program> <length> <7-bit patch> <CRC>` → ack `00 00`, then read back to verify            |

Changes made on the pedal itself (knobs, patch switching, name edits) arrive as messages
and update the UI.

**Safety.** `isAllowedOutgoing()` in `messages.ts` refuses any SysEx that the builders
cannot produce. That includes firmware mode (`01`), factory reset (`5B`), the file API
(`60 xx`) and the undocumented structural commands (`64 20 00 64 09…`, some of which
freeze the pedal). The MIDI log (`?debug`) shows a counter of refused messages.

**PTCF.** `parsePatch` keeps every byte it does not interpret. `buildPatch(parsePatch(x))`
therefore reproduces all 101 captured patches byte for byte. `ops.ts` keeps the PRM2
bitfields (edit slot, BPM / line-selector slots, invalid-slot flags) consistent the same
way the pedal does.

**Note on patch dumps.** Bytes after the PTCF chunk in an 848-byte dump are stale buffer
contents and change between reads, even when nothing was written. The app's checks
therefore compare the PTCF chunk (the first `length` bytes). An unmodified patch is still
written back with its full original 848 bytes. To compare whole dumps, as the hardware
tests do, read the longest patch (memory 078) right before each dump: the tail is then
deterministic.

## Adding a pedal or new effects

1. Find its identity: `amidi -p <port> -S 'F0 7E 7F 06 01 F7' -d` gives the family/model
   bytes (MS-50G+ = 6E/23, MS-70CDR+ = 6E/26).
2. Generate its effect map from zoom-explorer:
   `git clone https://github.com/thammer/zoom-explorer reference/zoom-explorer` and
   `npx tsx scripts/build-effect-map.ts reference/zoom-explorer/public/zoom-effect-mappings-<pedal>.json src/devices/<key>/effects.json`.
3. Create `src/devices/<key>/profile.ts` (copy the MS-70CDR+ one: patch count, slots per
   bank, patch length, max effects, tempo range, singleton modules) and `effect-info.ts`.
   The coverage test in `tests/unit/catalog.test.ts` shows which tooltips are missing.
4. Add the profile to `PROFILES` in `src/devices/registry.ts`.
5. Capture fixtures from the pedal (`npm run capture-fixtures -- tests/fixtures-<key>`) and
   extend the PTCF round-trip test.

## Limitations

- **No DSP/processor meter.** Per-effect DSP cost isn't in any available data. The pedal
  reports PROCESS OVERFLOW itself.
- **No tuner.**
- **Effect type changes** use the pedal's own default parameters for the new effect. They
  match the map's defaults.
- Patch **descriptions** (TXE1/TXJ1 text from factory patches) are kept, but they can't be
  edited.

## Credits

Protocol and effect map research: [zoom-explorer](https://github.com/thammer/zoom-explorer)
by Thomas Hammer (MIT). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Not affiliated
with ZOOM CORPORATION.
