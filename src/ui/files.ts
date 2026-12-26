import type { Item, Draft } from "../core/draft";
import { allowed } from "../core/validate";
import { contents, payload } from "../core/encode";
import { pool } from "../core/pool";
export async function dropped(data: DataTransfer) {
  const fallback = Array.from(data.files, (f) => ({ path: f.name, file: f }));
  const entries = Array.from(data.items, (i) => i.webkitGetAsEntry?.()).filter(
    Boolean,
  ) as FileSystemEntry[];
  if (!entries.length) return fallback;
  const items: Item[] = [];
  const found: { path: string; entry: FileSystemFileEntry }[] = [];
  async function visit(e: FileSystemEntry, prefix: string): Promise<void> {
    const path = prefix + e.name;
    if (e.isDirectory) {
      if (!allowed(path)) {
        items.push({ path, file: new Blob() });
        return;
      }
      const reader = (e as FileSystemDirectoryEntry).createReader();
      while (true) {
        const children = await new Promise<FileSystemEntry[]>((a, b) =>
          reader.readEntries(a, b),
        );
        if (!children.length) break;
        await pool(children, 8, (child) => visit(child, path + "/"));
      }
    } else found.push({ path, entry: e as FileSystemFileEntry });
  }
  await pool(entries, 8, (entry) => visit(entry, ""));
  const read: Item[] = new Array(found.length);
  await pool(found, 32, async ({ path, entry }, i) => {
    read[i] = { path, file: await new Promise<File>((a, b) => entry.file(a, b)) };
  });
  return items.concat(read);
}
export async function backup(d: Draft) {
  const data = await contents(d.items);
  const url = URL.createObjectURL(
    payload({
      ...d,
      items: d.items.map(({ path, from, remove, base, mode }, i) => ({ path, from, remove, base, mode, data: data[i] })),
    }),
  );
  download(url, "gitlift-session.json");
}
function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const saveFile = (file: Blob, name: string) =>
  download(URL.createObjectURL(file), name);
