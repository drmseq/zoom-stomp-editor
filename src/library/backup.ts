/**
 * Backup / restore file formats.
 *
 * JSON bank:  { format: "zoom-stomp-editor/backup", version: 1, device, firmware, createdAt,
 *               patchLength, slots: [{ slot, name, data(base64 of the 8-bit patch) }] }
 * JSON patch: { format: "zoom-stomp-editor/patch", version: 1, device, name, data }
 * .syx bank:  one "store to memory slot" SysEx message per slot (45 00 00 …), so any
 *             SysEx librarian can also send it to the pedal.
 */
import * as M from '../midi/messages';
import { getName, isPtcf, parsePatch } from '../patch/ptcf';

export const BACKUP_FORMAT = 'zoom-stomp-editor/backup';
export const PATCH_FORMAT = 'zoom-stomp-editor/patch';

export interface BackupSlot {
  slot: number;
  name: string;
  data: Uint8Array;
}

export interface Backup {
  device: string;
  firmware?: string;
  createdAt: string;
  patchLength: number;
  slots: BackupSlot[];
}

export class BackupFormatError extends Error {}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function backupToJson(b: Backup): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: 1,
      device: b.device,
      firmware: b.firmware,
      createdAt: b.createdAt,
      patchLength: b.patchLength,
      slots: b.slots.map((s) => ({ slot: s.slot, name: s.name, data: toBase64(s.data) })),
    },
    null,
    1,
  );
}

export function patchToJson(device: string, name: string, data: Uint8Array): string {
  return JSON.stringify({ format: PATCH_FORMAT, version: 1, device, name, data: toBase64(data) }, null, 1);
}

function checkPatchData(data: Uint8Array, patchLength: number, where: string): void {
  if (data.length > patchLength)
    throw new BackupFormatError(`${where}: patch is ${data.length} bytes (max ${patchLength})`);
  if (!isPtcf(data)) throw new BackupFormatError(`${where}: not a Zoom MS Plus patch`);
  try {
    parsePatch(data);
  } catch (e) {
    throw new BackupFormatError(`${where}: ${(e as Error).message}`);
  }
}

/**
 * Parse a backup file (JSON bank, JSON single patch, or .syx bank).
 * A single patch is returned as a one-slot backup with slot = -1.
 */
export function parseBackupFile(
  content: string | Uint8Array,
  opts: { device: string; patchLength: number; perBank: number },
): Backup {
  if (content instanceof Uint8Array && content[0] === 0xf0) return parseSyxBank(content, opts);
  const text = typeof content === 'string' ? content : new TextDecoder().decode(content);
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackupFormatError('The file is neither a JSON backup nor a .syx bank');
  }
  if (json.format === PATCH_FORMAT) {
    const data = fromBase64(String(json.data ?? ''));
    checkPatchData(data, opts.patchLength, 'Patch');
    return {
      device: String(json.device ?? opts.device),
      createdAt: new Date().toISOString(),
      patchLength: opts.patchLength,
      slots: [{ slot: -1, name: String(json.name ?? getName(parsePatch(data))), data }],
    };
  }
  if (json.format !== BACKUP_FORMAT) throw new BackupFormatError('Unknown file format');
  if (json.device !== opts.device)
    throw new BackupFormatError(`This backup is for ${String(json.device)}, not ${opts.device}`);
  const rawSlots = Array.isArray(json.slots) ? (json.slots as Record<string, unknown>[]) : [];
  const slots = rawSlots.map((s, i) => {
    const slot = Number(s.slot);
    if (!Number.isInteger(slot) || slot < 0) throw new BackupFormatError(`Entry ${i}: bad slot number`);
    const data = fromBase64(String(s.data ?? ''));
    checkPatchData(data, opts.patchLength, `Slot ${slot + 1}`);
    return { slot, name: String(s.name ?? getName(parsePatch(data))), data };
  });
  return {
    device: opts.device,
    firmware: json.firmware ? String(json.firmware) : undefined,
    createdAt: String(json.createdAt ?? ''),
    patchLength: opts.patchLength,
    slots,
  };
}

/** Bank as a .syx file: one slot-store message per patch. */
export function backupToSyx(b: Backup, deviceId: number, perBank: number): Uint8Array {
  const msgs = b.slots.map((s) => M.writeSlot(deviceId, s.slot, perBank, s.data, b.patchLength));
  const out = new Uint8Array(msgs.reduce((n, m) => n + m.length, 0));
  let o = 0;
  for (const m of msgs) {
    out.set(m, o);
    o += m.length;
  }
  return out;
}

function parseSyxBank(
  bytes: Uint8Array,
  opts: { device: string; patchLength: number; perBank: number },
): Backup {
  const slots: BackupSlot[] = [];
  let start = -1;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0xf0) start = i;
    else if (bytes[i] === 0xf7 && start >= 0) {
      const msg = bytes.subarray(start, i + 1);
      // A stored-slot message has the same layout as a slot dump from the pedal.
      const parsed = M.parseIncoming(msg, msg[3]);
      if (parsed.kind === 'slotDump') {
        if (!parsed.crcOk) throw new BackupFormatError('A patch in the .syx file failed its CRC check');
        const slot = parsed.bank * opts.perBank + parsed.program;
        checkPatchData(parsed.data, opts.patchLength, `Slot ${slot + 1}`);
        slots.push({ slot, name: getName(parsePatch(parsed.data)), data: parsed.data });
      } else if (parsed.kind === 'currentPatch') {
        if (!parsed.crcOk) throw new BackupFormatError('The patch in the .syx file failed its CRC check');
        checkPatchData(parsed.data, opts.patchLength, 'Patch');
        slots.push({ slot: -1, name: getName(parsePatch(parsed.data)), data: parsed.data });
      }
      start = -1;
    }
  }
  if (!slots.length) throw new BackupFormatError('No Zoom patches found in the .syx file');
  return { device: opts.device, createdAt: new Date().toISOString(), patchLength: opts.patchLength, slots };
}

export function backupFileName(device: string, ext: 'json' | 'syx', date = new Date()): string {
  const d = date.toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
  return `${device.replace(/[^A-Za-z0-9+-]/g, '')}-backup-${d}.${ext}`;
}

/** Trigger a browser download. */
export function downloadFile(name: string, content: string | Uint8Array, type: string): void {
  const blob = new Blob([content as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
