import type { Draft } from "./draft";
import { filterItems } from "./ignore";
import { allowed } from "./path";
import { pool } from "./pool";
export { allowed } from "./path";
const sensitive =
  /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED )?PRIVATE KEY-----|github_pat_[\w]{40,}|gh[pousr]_[A-Za-z0-9]{32,}|glpat-[\w-]{18,}|AKIA[A-Z0-9]{16}|sk_live_[a-zA-Z0-9]{20,}/;
const clean = new WeakSet<Blob>();
export class SecretWarning extends Error {
  constructor(public path: string, public file: Blob) {
    super(`Possible credential in ${path}. Remove the file or redact it before pushing.`);
  }
}
export async function inspect(d: Draft, checked = new WeakMap<Blob,string>()) {
  if (sensitive.test(d.message))
    throw Error(
      "Possible credential in your commit message. Remove it before pushing.",
    );
  const names = new Set<string>();
  const written = d.items.filter(i => !i.remove);
  const removed = d.items.flatMap(i => i.from ? [i.from] : i.remove ? [i.path] : []);
  const valid = await filterItems(written);
  if (valid.length !== written.length || !removed.every(allowed))
    throw Error(
      "Draft contains private or ignored paths. Remove them before pushing.",
    );
  for (const path of [...written.map(i => i.path), ...removed]) {
    const normalized = path.normalize("NFC").toLowerCase();
    if (names.has(normalized))
      throw Error(`Duplicate or case-conflicting path: ${path}`);
    names.add(normalized);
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
  await pool(written.filter(i => !clean.has(i.file)), 6, async ({ path, file }) => {
    let tail = "";
    for (let i = 0; i < file.size; i += 1048576) {
      const text = tail + (await file.slice(i, i + 1048576).text());
      if (sensitive.test(text)) {
        if (checked.get(file) === path) return;
        throw new SecretWarning(path, file);
      }
      tail = text.slice(-160);
    }
    clean.add(file);
  });
}
