import type { Item } from "./draft";
export async function encode(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768)
    text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
export async function contents(
  items: Item[],
  progress?: (bytes: number) => void,
) {
  let worker: Worker | undefined;
  const output: Blob[] = [];
  let done = 0;
  const size = 3 * 1024 * 1024;
  try {
    try {
      const url = URL.createObjectURL(
        new Blob(
          [
            `onmessage=async e=>{try{postMessage(await (${encode.toString()})(e.data))}catch{postMessage(null)}}`,
          ],
          { type: "text/javascript" },
        ),
      );
      try {
        worker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {}
    async function chunk(file: Blob): Promise<string> {
      if (worker) {
        const w = worker;
        try {
          return await new Promise<string>((ok, fail) => {
            w.onmessage = (e) => (e.data === null ? fail() : ok(e.data));
            w.onerror = fail;
            w.postMessage(file);
          });
        } catch {
          w.terminate();
          worker = undefined;
        }
      }
      return encode(file);
    }
    for (const { file } of items) {
      const parts: Blob[] = [];
      for (let i = 0; i < file.size; i += size) {
        const piece = file.slice(i, i + size);
        parts.push(new Blob([await chunk(piece)]));
        done += piece.size;
        progress?.(done);
      }
      output.push(new Blob(parts));
    }
    return output;
  } finally {
    worker?.terminate();
  }
}
export function payload(value: unknown) {
  const parts: BlobPart[] = [];
  function write(v: unknown) {
    if (v instanceof Blob) {
      parts.push('"', v, '"');
      return;
    }
    if (Array.isArray(v)) {
      parts.push("[");
      v.forEach((entry, i) => {
        if (i) parts.push(",");
        write(entry);
      });
      parts.push("]");
      return;
    }
    if (v && typeof v === "object") {
      parts.push("{");
      let first = true;
      for (const [key, entry] of Object.entries(v)) {
        if (entry === undefined) continue;
        if (!first) parts.push(",");
        first = false;
        parts.push(JSON.stringify(key), ":");
        write(entry);
      }
      parts.push("}");
      return;
    }
    parts.push(JSON.stringify(v));
  }
  write(value);
  return new Blob(parts, { type: "application/json" });
}
