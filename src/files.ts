import ignore from "ignore";
export type Item = { path: string; file: Blob };
export async function filterItems(items: Item[]) {
  const safe = items.filter((i) => allowed(i.path));
  const rules = new Map<string, ReturnType<typeof ignore>>();
  for (const i of safe) {
    if (i.path.split("/").pop() === ".gitignore")
      rules.set(i.path.slice(0, -10), ignore().add(await i.file.text()));
  }
  return safe.filter(({ path }) => {
    let prefix = "";
    for (const name of path.split("/")) {
      if (rules.get(prefix)?.ignores(path.slice(prefix.length))) return false;
      prefix += name + "/";
    }
    return true;
  });
}
export function allowed(path: string) {
  return (
    !!path &&
    !path
      .split("/")
      .some(
        (p) =>
          !p ||
          /^(\.{1,2}|\.git|node_modules|\.DS_Store|\.env(\..*)?|\.ssh|\.npmrc|id_rsa|id_ed25519|.*\.(pem|key|p12))$/i.test(
            p,
          ) ||
          /[\\\x00-\x1f]/.test(p),
      )
  );
}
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
export function encode(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () =>
      reject(Error("Unable to read file. Try adding it again."));
    reader.readAsDataURL(file);
  });
}
export async function contents(items: Item[]) {
  let worker: Worker | undefined;
  const output: string[] = [];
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
      worker = new Worker(url);
      URL.revokeObjectURL(url);
    } catch {}
    for (const item of items) {
      if (worker) {
        const w = worker;
        try {
          output.push(
            await new Promise<string>((ok, fail) => {
              w.onmessage = (e) => (e.data === null ? fail() : ok(e.data));
              w.onerror = fail;
              w.postMessage(item.file);
            }),
          );
          continue;
        } catch {
          w.terminate();
          worker = undefined;
        }
      }
      output.push(await encode(item.file));
    }
    return output;
  } finally {
    worker?.terminate();
  }
}
export type Draft = {
  items: Item[];
  message: string;
  repo: string;
  branch: string;
  provider: string;
};
export const empty: Draft = {
  items: [],
  message: "",
  repo: "",
  branch: "",
  provider: "GitHub",
};
export async function backup(d: Draft) {
  const data = await contents(d.items);
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify({
          ...d,
          items: d.items.map(({ path }, i) => ({ path, data: data[i] })),
        }),
      ],
      { type: "application/json" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "gitlift-session.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function restore(file: File): Promise<Draft> {
  const { items, message, repo, branch, provider } = JSON.parse(
    await file.text(),
  );
  if (
    ![message, repo, branch].every((s) => typeof s === "string") ||
    !["GitHub", "GitLab"].includes(provider) ||
    !Array.isArray(items)
  )
    throw Error("Invalid backup");
  return {
    message,
    repo,
    branch,
    provider,
    items: items.map(({ path, data }) => {
      if (!allowed(path) || typeof data !== "string")
        throw Error("Invalid file");
      return {
        path,
        file: new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
      };
    }),
  };
}
