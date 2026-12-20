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
    typeof path === "string" &&
    !!path &&
    !path
      .split("/")
      .some(
        (p) =>
          !p ||
          /^(\.{1,2}|\.git|node_modules|\.DS_Store|\.env(\..*)?|\.ssh|\.npmrc|id_(rsa|dsa|ed25519|ecdsa)|\.aws|\.gnupg|\.netrc|\.git-credentials|credentials\.json|.*\.(pem|key|p12|pfx|jks|keystore))$/i.test(
            p,
          ) ||
          /[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|[. ]$/.test(p),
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
      worker = new Worker(url);
      URL.revokeObjectURL(url);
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
export type Draft = {
  items: Item[];
  message: string;
  repo: string;
  branch: string;
  provider: string;
  mirror?: { repo: string; branch: string };
};
export const empty: Draft = {
  items: [],
  message: "",
  repo: "",
  branch: "",
  provider: "GitHub",
};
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
export async function backup(d: Draft) {
  const data = await contents(d.items);
  const url = URL.createObjectURL(
    payload({
      ...d,
      items: d.items.map(({ path }, i) => ({ path, data: data[i] })),
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "gitlift-session.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function restore(file: File): Promise<Draft> {
  const { items, message, repo, branch, provider, mirror } = JSON.parse(
    await file.text(),
  );
  if (
    ![message, repo, branch].every((s) => typeof s === "string") ||
    !["GitHub", "GitLab"].includes(provider) ||
    (mirror !== undefined &&
      (provider !== "GitHub" ||
        !mirror ||
        typeof mirror.repo !== "string" ||
        typeof mirror.branch !== "string")) ||
    !Array.isArray(items)
  )
    throw Error("Invalid backup");
  return {
    message,
    repo,
    branch,
    provider,
    mirror: mirror ? { repo: mirror.repo, branch: mirror.branch } : undefined,
    items: items.map(({ path, data }: { path: string; data: string }) => {
      if (!allowed(path) || typeof data !== "string")
        throw Error("Invalid file");
      return {
        path,
        file: new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
      };
    }),
  };
}

const sensitive =
  /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED )?PRIVATE KEY-----|github_pat_[\w]{40,}|gh[pousr]_[A-Za-z0-9]{32,}|glpat-[\w-]{18,}|AKIA[A-Z0-9]{16}|sk_live_[a-zA-Z0-9]{20,}/;
export async function inspect(d: Draft) {
  if (sensitive.test(d.message))
    throw Error(
      "Possible credential in your commit message. Remove it before pushing.",
    );
  const names = new Set<string>();
  const valid = await filterItems(d.items);
  if (valid.length !== d.items.length)
    throw Error(
      "Draft contains private or ignored paths. Remove them before pushing.",
    );
  for (const { path, file } of valid) {
    const normalized = path.normalize("NFC").toLowerCase();
    if (names.has(normalized))
      throw Error(`Duplicate or case-conflicting path: ${path}`);
    names.add(normalized);
    let tail = "";
    for (let i = 0; i < file.size; i += 1048576) {
      const text = tail + (await file.slice(i, i + 1048576).text());
      if (sensitive.test(text))
        throw Error(
          `Possible credential in ${path}. Remove the file or redact it before pushing.`,
        );
      tail = text.slice(-160);
    }
  }
  for (const name of names) {
    let index = name.indexOf("/");
    while (index >= 0) {
      if (names.has(name.slice(0, index)))
        throw Error(
          `A file conflicts with a folder in ${name}. Rename one before pushing.`,
        );
      index = name.indexOf("/", index + 1);
    }
  }
}
