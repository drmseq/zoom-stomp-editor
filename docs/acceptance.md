# Acceptance checklist: real MS-70CDR+

Run once with the pedal on USB, Chrome, `npm run dev`, http://localhost:5173/?debug
(the `?debug` flag opens the MIDI log with its "rejected by allowlist" counter).
Use memory **100** for anything that writes. Back it up first with **Backup**.

| # | Check | Result |
|---|---|---|
| 1 | **Connect** shows "MS-70CDR+ · fw 1.00" and all 100 patch names within ~10 s | |
| 2 | A knob change in the browser shows on the pedal display in < 100 ms; after a fast drag the pedal ends on the final value | |
| 3 | A knob turned on the pedal updates the browser within 1 s | |
| 4a | **Add** an effect (drag into a gap) → appears on the pedal and after **Reload** | |
| 4b | Fill to 6 effects; a 7th is refused (+ buttons disabled, tooltip explains) | |
| 4c | **Delete** (drag to the remove zone) → gone on the pedal | |
| 4d | **Drag-reorder** → new order on the pedal | |
| 4e | **Replace type** (drop a library effect on a pedal) → new type on the pedal | |
| 4f | **On/off** (footswitch) → LED on the pedal | |
| 4g | **Rename** → new name on the pedal | |
| 4h | **Tempo** → pedal tempo changes | |
| 5 | **Save** to memory 100 → survives a power cycle. Saving to a memory other than the current one asks first | |
| 6 | **Backup** (.json) → change several memories → **Restore** those memories from the file → read-back identical (PTCF) | |
| 7 | Hovering/focusing any effect shows its tooltip. **Compare modulation** lists all 43 algorithms, including every chorus | |
| 8 | MIDI log: 0 messages rejected by the allowlist during the whole checklist | |

Results are recorded in the "Acceptance run" section below.

## Acceptance run

_Not yet run._
