import type { Draft } from "./draft";
import { filterItems } from "./ignore";
export { allowed } from "./path";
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
