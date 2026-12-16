import type { GameState } from "../state";
import { migrate } from "./migrations";

const EXPORT_PREFIX = "MTSAVE1:";

/** Deep-copy safe JSON round-trip for storage. */
export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

export function deserialize(json: string): GameState {
  const raw = JSON.parse(json);
  return migrate(raw) as GameState;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** FNV-1a checksum so a mangled paste is caught before it overwrites a save. */
function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** A copy-pasteable backup string. */
export function exportSave(state: GameState): string {
  const json = serialize(state);
  return `${EXPORT_PREFIX}${checksum(json)}:${toBase64(json)}`;
}

export function importSave(text: string): GameState {
  const trimmed = text.trim();
  if (!trimmed.startsWith(EXPORT_PREFIX)) throw new Error("That doesn't look like a save string.");
  const rest = trimmed.slice(EXPORT_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep < 0) throw new Error("Save string is incomplete.");
  const sum = rest.slice(0, sep);
  let json: string;
  try {
    json = fromBase64(rest.slice(sep + 1));
  } catch {
    throw new Error("Save string is damaged.");
  }
  if (checksum(json) !== sum) throw new Error("Save string is damaged (checksum mismatch).");
  return deserialize(json);
}
