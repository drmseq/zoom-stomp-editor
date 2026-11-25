# Zoom MS-70CDR+ Browser Patch Editor — Plan

## Context
The user owns a **Zoom MS-70CDR+** (connected via USB as `ZOOM MS Plus Series`) and wants a browser-based patch editor similar to the Handy Guitar Lab app (screenshot), with:
- a drag-and-drop pedalboard of effects (add / remove / reorder / swap type)
- live editing, with every change sent to the pedal instantly
- the ability to read, save and restore patches on the pedal (backup and restore)
- a tooltip for every algorithm: which real pedal it models, where it is useful, and how it differs from its siblings (e.g. the ~17 choruses)
- a test suite to support future development
- an architecture that can take other Zoom MS+ pedals later

The project directory is empty except for `pdf/` (manual, FX list, patch list, Handy Guitar Lab guide). It is not a git repo.

User decisions: **React + @dnd-kit** stack. Hardware tests may use the **edit buffer plus memory slot 100** as scratch space. Slot 100 is backed up before the tests and restored afterwards.

## Verified facts (probed on the user's pedal, read-only)
- Identity reply: `F0 7E 00 06 02 52 6E 00 26 00 31 2E 30 30 F7`, meaning family **0x6E**, model **0x26**, firmware **1.00**. zoom-explorer was measured on fw 1.20; a firmware update is optional, so we note it in the README.
- Header: `F0 52 00 6E … F7`.
- `44` returns `43 64 00 50 06 64 00 0A 00 02 …`: **100 patches**, patch length **848 bytes** (0x0650), **10 patches per bank**.
- `64 13` (request current patch) returns `64 12 01 <len LSB MSB> <7-bit packed PTCF> <5-byte CRC>`, 985 bytes total. A "PTCF … TXJ1 TXE1 EDTB PRM2 NAME" structure was confirmed.
- The manual says a patch holds up to **6 effects**. There are 150 effect types: DYN 13, FILTER 23, MOD 43, SFX 9, DELAY 29, REVERB 33.

## Reference source (MIT; vendor and port with attribution)
`github.com/thammer/zoom-explorer` (MIT, © Thomas Hammer) will be cloned into `./reference/zoom-explorer` inside the project. This is a read-only reference and is listed in `.gitignore`. Relevant files:
- `public/zoom-effect-mappings-ms70cdrp.json`: all 150 effects, each with param names, value labels, max and default. **Vendor this file**, trimmed at build time.
- `src/tools.ts`: `crc32`, `seven2eight`, `eight2seven`. Port these.
- `src/ZoomPatch.ts`: `readPTCFChunks`, `buildPTCFChunk`, EDTB bit widths `[12,12,12,12,12,8,8,8,12,8,8,8,12,8,8,8,1,1,1]` (24 bytes per effect), NAME length 32. Port as a clean module.
- `src/ZoomDevice.ts`: message table (lines 35–64), `setEffectParameterForCurrentPatch` (769), `uploadPatchToMemorySlot` (1401), `getSysexForCurrentPatch` (1560), `getSevenBitCRC` (1790, which computes `crc32(data) ^ 0xFFFFFFFF` split into five 7-bit bytes).

Add a `THIRD_PARTY_NOTICES.md` with the MIT text.

### Protocol messages we use (allowlist)
| Purpose | Bytes after `F0 52 00 6E` |
|---|---|
| Edit mode on/off | `50` / `51` |
| Bank/patch info | `44` → `43 …` |
| Read current patch | `64 13` → `64 12 01 lenL lenM data crc5` |
| Upload to edit buffer | `64 12 01 lenL lenM data crc5` |
| Read slot | `46 00 00 bankL bankM progL progM` → `45 00 00 …` |
| Write slot | `45 00 00 bankL bankM progL progM lenL lenM data crc5` → ack `00 00` |
| Param change | `64 20 00 slot param v0 v1 v2 v3 v4` (value as 5×7-bit; param 0 = on/off, 1 = effect ID, 2+ = knobs); ack `64 20 01 …` |
| Tempo | `64 20 00 64 02 …` |
| Patch select | standard Bank Select (CC0/CC32) + Program Change |

**Never sent:** `01` (firmware mode), `5B` (factory reset), `60 xx` (file API), `64 20 00 64 09` with a value > 0x0A (freezes the pedal). The transport layer refuses any outgoing SysEx that does not match an allowlisted builder, and a unit test covers this.

## Architecture
Vite + TypeScript (strict) + React 18 + @dnd-kit + zustand. Tests use Vitest and React Testing Library (jsdom). E2E uses Playwright (Chromium). The output is a static build. It runs in Chrome/Edge on `localhost` via `npm run dev`, because Web MIDI with SysEx needs a secure context.

```
src/
  midi/
    sysex.ts          7↔8-bit packing, crc32, zoomCrc5
    messages.ts       builders/parsers for every row above + isAllowed()
    transport.ts      MidiTransport interface; WebMidiTransport (requestMIDIAccess({sysex:true}))
                      serialized send queue, request/response with timeout, per-param throttle (~20 ms, trailing value guaranteed)
    ZoomDevice.ts     connect/identify → profile, enableEdit, getCurrentPatch, setParam, uploadEditBuffer,
                      readSlot, writeSlot, selectSlot, events from pedal (knob turned, patch switched, 64 20 00, PC)
  devices/
    DeviceProfile.ts  {familyId, modelId, name, patchCount, perBank, patchLength, maxEffects, nameLength, effects, info}
    registry.ts       identity → profile (MS-70CDR+ now; MS-50G+ 0x6E/0x23, MS-60B+ later)
    ms70cdrp/         profile.ts, effects.json (vendored map), effect-info.ts (tooltip content)
  patch/
    model.ts          Patch, EffectSlot (device-agnostic)
    ptcf.ts           parse/build PTCF ↔ Patch (byte-exact round trip)
    ops.ts            pure ops: addEffect, removeEffect, moveEffect, replaceEffect(defaults), setParam, toggle, rename, setTempo
  state/store.ts      zustand: connection, current patch, slot list, dirty flag, undo/redo, sync status
  library/
    backup.ts         export/import JSON bank (base64 PTCF per slot + metadata) and .syx
    localLibrary.ts   IndexedDB library for patches kept off the pedal
  ui/
    App, ConnectionBanner, PatchHeader (slot picker, name edit, Save, Undo), PatchListDrawer,
    Pedalboard (dnd-kit sortable, max 6), PedalCard (category color, LED, first 4 knobs, footswitch = on/off),
    ParamPanel (all params of selected effect: Knob/Select/Toggle by value list), EffectBrowser (category tabs + search, drag source),
    EffectTooltip, BackupRestoreDialog, ConfirmDialog
  testing/FakeZoomPedal.ts   simulated pedal behind MidiTransport (shared by unit, component, e2e tests and a ?demo mode)
scripts/capture-fixtures.ts  read-only dump of current patch + all 100 slots into tests/fixtures (Node + JZZ Web-MIDI polyfill)
tests/{unit,component,hw}/, e2e/
```

### Live-sync rules
- **Knob, select or toggle:** update the store optimistically, then send a throttled `64 20 00` param message. On/off uses param 0.
- **Change effect type** (drop onto an existing pedal, or "Change"): send param 1 with the new ID, apply the defaults from the map, then re-read with `64 13` to reconcile.
- **Add, delete or reorder by drag:** apply a pure op, build PTCF, upload it to the edit buffer (`64 12`), then re-read to verify. Uploading the whole patch is safer than the less-understood move/insert commands.
- **Changes made on the pedal** (knobs, footswitch patch change): listen for `64 20 00`, `64 26` and Program Change, then refresh the store.
- **Save:** write the edit buffer to the current slot (`45 00 00`). Ask for confirmation when the target slot differs or already holds another patch.

### Patch management
- On connect, read all 100 slot names (progress bar) into the drawer. Clicking a slot selects it via Program Change.
- **Backup:** export all slots, or the current patch, as JSON plus `.syx`.
- **Restore:** import a file, preview it, pick target slots, auto-backup the slots about to be overwritten, then write and verify by reading back.
- **Local library:** save, load and drag patches between the browser and the pedal.

### Effect descriptions (tooltips)
`effect-info.ts` holds one entry per effect ID, with these fields:
- `zoomText`: verbatim from the FX-list PDF
- `modeledAfter`: the real unit and era, e.g. CE-1 → BOSS CE-1 Chorus Ensemble (1976)
- `character`: what it sounds like
- `bestFor`: genres and uses
- `vsSiblings`: why to choose it over similar algorithms in its category

Authoring sources: the FX list (already extracted to text), the manual, and general knowledge. The entry says so where a model is inferred rather than stated by Zoom.

The tooltip appears on hover/focus in the EffectBrowser and on pedals. A "compare" view shows all siblings of a category side by side.

### Out of scope for v1
- **Processor-load meter:** the per-effect DSP cost is not in any data source. Later we could measure it empirically, or show a warning if the pedal rejects a combination.
- **Tuner**

## Implementation order
1. `git init`; scaffold Vite/React/TS, ESLint/Prettier, Vitest, Playwright. Port `sysex.ts`. Write the capture script and **capture real fixtures** (read-only).
2. `messages.ts` + allowlist, `ptcf.ts` (round-trip against all 100 fixtures), `ops.ts`, profile + vendored map.
3. `transport.ts`, `ZoomDevice.ts`, `FakeZoomPedal`, connection UI.
4. Pedalboard, PedalCard, ParamPanel with live param edits; listen for changes made on the pedal.
5. EffectBrowser plus dnd: add, reorder, replace, delete; undo/redo.
6. Patch list, save, rename, backup/restore, local library.
7. `effect-info.ts` for all 150 effects, plus tooltips and the compare view.
8. E2E, hardware tests, README (setup, browser support, firmware note, architecture, how to add a pedal).

## Tests
- **Unit:** packing round trips; CRC against captured dumps; golden bytes for every message builder; the allowlist rejects forbidden messages; PTCF parse→build is byte-identical for all fixtures; patch ops (max 6 effects, defaults on replace, move indices); map integrity (every param has max/default); every effect ID has an `effect-info` entry.
- **Integration:** ZoomDevice ↔ FakeZoomPedal (request/response, timeouts, throttle coalescing, events from the pedal, write→ack).
- **Component (RTL):** knob mouse and keyboard input sends the right message; dnd reorder via the dnd-kit keyboard sensor uploads the patch; tooltip content; save confirmation.
- **E2E (Playwright):** the app with an injected fake `requestMIDIAccess`, asserting the SysEx sent for each flow.
- **Hardware** (`npm run test:hw`, opt-in, `ZOOM_HW=1`): identify; read current patch; change a param in the edit buffer, read it back and restore it; back up slot 100, write a test patch, verify, restore the original slot 100.
- `npm test` = unit + component; `npm run e2e`; `npm run test:hw`.

## Verification
1. `npm test` and `npm run e2e` both pass.
2. `npm run test:hw` passes with the pedal connected, and slot 100 is unchanged afterwards (compare the dumps).
3. Manual run (`npm run dev`, Chrome) on the real pedal, using Claude-in-Chrome to drive it:
   - connect; the patch list shows the names from the pedal
   - turning a knob is audible and shows on the pedal display
   - dragging changes the order on the pedal
   - adding a chorus from the browser works
   - Save to slot 100 persists across a power cycle
   - backup, then restore round-trips
   - tooltips appear for every effect

## Definition of done (finish line)
v1 is **done** when every box below is checked. Anything not listed (DSP meter, tuner, other pedals) is v2 and does not block the finish.

**Automated**
- [x] `npm run build` succeeds with zero TypeScript errors; `npm run lint` is clean.
- [x] `npm test` is green. It includes a PTCF parse→build byte-identical round trip for **all 101 captured fixtures** (100 slots + current patch).
- [x] `npm run e2e` is green for these flows: connect, knob edit, toggle, change type, add, delete, reorder, save, backup, restore.
- [ ] `npm run test:hw` is green on the user's pedal. A post-run dump of slot 100 is byte-identical to the pre-run dump.
  - **Status:** `test:hw` is green (8/8). The stored patch in slot 100 (its PTCF chunk, 252 bytes) is byte-identical to the pre-run dump. The full 848-byte dump is **not**: the bytes after the PTCF chunk are a RAM buffer that keeps fragments of earlier reads, and they differ between reads with nothing written (see docs/acceptance.md, "Note on full 848-byte dumps"). **Open, awaiting the user's decision** on whether to compare the stored patch instead.
- [x] A coverage test proves all **150** effect IDs have a map entry and a complete `effect-info` entry (all 5 fields non-empty).

**On the real MS-70CDR+ (manual checklist in `docs/acceptance.md`, run once and ticked)**
- [x] Connect shows "MS-70CDR+ fw 1.00" and all 100 patch names within ~10 s.
- [x] A knob change in the browser shows on the pedal display in under 100 ms, with no stuck or skipped final value after a fast drag.
- [x] A knob turned on the pedal updates the browser within 1 s.
- [x] Each of these is reflected on the pedal and survives a re-read: add (up to the 6-effect limit, with a 7th refused in the UI), delete, drag-reorder, replace type, on/off, rename, tempo.
- [x] Save writes to the chosen slot and survives a power cycle. Overwriting a different slot asks for confirmation.
- [ ] Full backup to file → change several slots → restore from the file returns those slots to byte-identical dumps.
  - **Status:** on the real pedal, memory 100 was changed and restored from the file; its stored patch (PTCF) is identical. Only memory 100 was used, by agreement with the user. Restoring three slots is covered by e2e against the simulated pedal. Full 848-byte dumps cannot match, for the same reason as above. **Open, awaiting the same decision.**
- [x] Hovering or focusing any effect shows its tooltip. The chorus "compare" view lists all chorus variants.
- [x] No forbidden SysEx is ever sent: the transport allowlist is tested, and the dev-mode MIDI log shows no rejected messages during the checklist.

**Handover**
- [x] README covers setup, the supported browsers, the firmware note, an architecture overview, how to run each test tier, and "how to add another MS+ pedal".
- [x] `THIRD_PARTY_NOTICES.md` is present.
- [x] All work is committed in the local git repo. Nothing is pushed unless the user asks.
- [x] Short final report to the user: what works, the test results, and known limitations.
