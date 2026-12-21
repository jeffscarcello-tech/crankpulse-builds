// Loads the app's own modules (the same files the phone runs) into a plain context for node tests.
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
export function loadCP(files = ['util.js', 'geo.js', 'recorder.js', 'export.js']) {
  const ctx = vm.createContext({ Date, Math, console, Uint8Array, DataView, TextDecoder, JSON, Object, Array, isFinite, Number, String, parseFloat, parseInt, escape, decodeURIComponent });
  ctx.globalThis = ctx;
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  return ctx.CP;
}
