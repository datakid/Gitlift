import type { Item, Draft } from "../core/draft";
import { allowed } from "../core/validate";
import { contents, payload } from "../core/encode";
export async function dropped(data: DataTransfer) {
  const fallback = Array.from(data.files, (f) => ({ path: f.name, file: f }));
  const entries = Array.from(data.items, (i) => i.webkitGetAsEntry?.()).filter(
    Boolean,
  ) as FileSystemEntry[];
  if (!entries.length) return fallback;
  const items: Item[] = [];
  async function visit(e: FileSystemEntry, prefix: string) {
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
        for (const child of children) await visit(child, path + "/");
      }
    } else
      items.push({
        path,
        file: await new Promise<File>((a, b) =>
          (e as FileSystemFileEntry).file(a, b),
        ),
      });
  }
  for (const entry of entries) await visit(entry, "");
  return items;
}
export async function backup(d: Draft) {
  const data = await contents(d.items);
  const url = URL.createObjectURL(
    payload({
      ...d,
      items: d.items.map(({ path, from, remove, base }, i) => ({ path, from, remove, base, data: data[i] })),
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "gitlift-session.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
