import { allowed } from "./path";
import type { Item } from "./draft";
import ignore from "ignore";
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
