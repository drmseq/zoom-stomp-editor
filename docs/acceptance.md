# Acceptance checklist: real MS-70CDR+

Run once with the pedal on USB, Chrome, `npm run dev`, http://localhost:5173/?debug
(the `?debug` flag opens the MIDI log with its "rejected by allowlist" counter).
Use memory **100** for anything that writes. Back it up first with **Backup**.

| # | Check | Result |
|---|---|---|
| 1 | **Connect** shows "MS-70CDR+ · fw 1.00" and all 100 patch names within ~10 s | ✅ connected in 0.2 s; all 100 names in 1.5 s |
| 2 | A knob change in the browser shows on the pedal display in < 100 ms; after a fast drag the pedal ends on the final value | ✅ key press → pedal "accepted" echo in 27–84 ms; after 137 rapid changes the pedal held the UI's final value (63) |
| 3 | A knob turned on the pedal updates the browser within 1 s | ✅ 9 messages (effect select + parameter) → DOM updated in 27–40 ms; tempo knob → BPM field followed; UI model equals the pedal's buffer |
| 4a | **Add** an effect (drag into a gap) → appears on the pedal and after **Reload** | ✅ Plate Reverb added at the end (pedal read-back) |
| 4b | Fill to 6 effects; a 7th is refused (+ buttons disabled, tooltip explains) | ✅ "A patch holds at most 6 effects" |
| 4c | **Delete** (drag to the remove zone) → gone on the pedal | ✅ |
| 4d | **Drag-reorder** → new order on the pedal | ✅ BPM moved from 1st to 3rd |
| 4e | **Replace type** (drop a library effect on a pedal) → new type on the pedal | ✅ Clone Chorus → Chorus Five |
| 4f | **On/off** (footswitch) → LED on the pedal | ✅ bypass in the pedal's buffer |
| 4g | **Rename** → new name on the pedal | ✅ "ACCEPT TEST" |
| 4h | **Tempo** → pedal tempo changes | ✅ 96 BPM |
| 5 | **Save** to memory 100 → survives a power cycle. Saving to a memory other than the current one asks first | ✅ saved, read-back identical, still there after power-off/on; "Overwrite memory 099?" shown, Cancel left 099 untouched |
| 6 | **Backup** (.json) → change several memories → **Restore** those memories from the file → read-back identical (PTCF) | ✅ 100-patch backup; memory 100 changed then restored from the file through the Restore dialog, PTCF identical; the overwritten version was auto-saved to the library. (Only memory 100 was used, by agreement; multi-memory restore is covered by e2e.) |
| 7 | Hovering/focusing any effect shows its tooltip. **Compare modulation** lists all 43 algorithms, including every chorus | ✅ 150/150 tooltips fully on screen with all sections (keyboard focus); compare shows 43 incl. 17 chorus/ensemble/detune |
| 8 | MIDI log: 0 messages rejected by the allowlist during the whole checklist | ✅ 0 |

Results are recorded in the "Acceptance run" section below.

## Acceptance run

2026-11-25, MS-70CDR+ firmware 1.00, desktop Chrome. Writes were limited to the edit buffer
and memory 100. Memory 100 was backed up first and is identical to its original contents
afterwards (PTCF chunk). The pedal was returned to memory 099, where it started.

Issues found during the run and fixed:
- fw 1.00 ignores the `64 12 01` edit-buffer upload. The editor now uploads with `28`.
- A burst of knob events arriving before a re-render did not accumulate. Fixed with a
  latest-value ref.
- Keyboard-focus scrolling in the library closed tooltips. They now follow the anchor.
- After the pedal was power-cycled the app still looked connected. It now detects
  USB unplug and replug and reconnects automatically.

### Re-check after the right-to-left layout change (same day)

The pedalboard was mirrored to match the pedal: stereo IN L/R on the right, OUT L/R on the
left, effect 1 rightmost. It was re-verified on the real pedal (memory 100, edit buffer only,
nothing saved). Every step was checked by reading the pedal's edit buffer back:

- Layout: effect 1 is rightmost; the Input jacks are right of the chain and the Output jacks left of it.
- Drag a library effect into the input-side gap: inserted as effect 1.
- Drag effect 1 onto effect 3: it moves to position 3.
- Drop a library effect on effect 2: its type is replaced.
- "Move toward output": the selected effect moves one step toward the output.
- Drag to the remove zone: the effect is deleted.
- 0 messages rejected. Memory 100 was then reloaded, so the edits were discarded. Its stored
  patch is identical to the pre-run capture. The pedal was returned to memory 099.

### Note on full 848-byte dumps

A dump of a memory is 848 bytes. Only the first `length` bytes (the PTCF chunk, 252 for
memory 100) are the stored patch. The rest comes from a RAM buffer that each read only
partly overwrites, so it holds fragments of patches read earlier. Reading memory 100 after
099 and after 005 gave 27 and 43 differing bytes respectively, all after byte 252, and
containing pieces of "Shimmer Reverb+" and "Bomber+". The tail therefore depends on the
pedal's read history, not on what is stored.

It can be made deterministic: read the longest patch on the pedal (memory 078, 464 bytes)
right before the dump. Two dumps of memory 100 taken this way were identical in all 848
bytes, even with unrelated reads in between. `npm run test:hw` uses this to check full
848-byte identity of memory 100 after the run and after a backup-file restore. Both pass.
