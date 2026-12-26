import { allowed } from "./validate";
export type Item = { path: string; file: Blob; remove?: true; from?: string; base?: string; mode?: "100644" | "100755" };
export type Draft = {
  items: Item[];
  message: string;
  repo: string;
  branch: string;
  provider: string;
  mirror?: { provider?: "Codeberg"; repo: string; branch: string; codeberg?: { repo: string; branch: string } };
};
export const empty: Draft = {
  items: [],
  message: "",
  repo: "",
  branch: "",
  provider: "GitHub",
};
export async function restore(file: Blob): Promise<Draft> {
  return validateDraft(JSON.parse(await file.text()), true);
}
export function validateDraft(value: unknown, backup = false): Draft {
  if (!value || typeof value !== "object") throw Error("Invalid draft");
  const { items, message, repo, branch, provider, mirror } = value as Draft;
  if (
    ![message, repo, branch].every((s) => typeof s === "string") ||
    !["GitHub", "GitLab", "Codeberg"].includes(provider) ||
    (mirror !== undefined &&
      (!mirror ||
        (provider === "GitHub" ? mirror.provider !== undefined :
          provider !== "GitLab" || mirror.provider !== "Codeberg" || mirror.codeberg !== undefined) ||
        typeof mirror.repo !== "string" ||
        typeof mirror.branch !== "string" ||
        (mirror.codeberg !== undefined && (!mirror.codeberg ||
          typeof mirror.codeberg.repo !== "string" || typeof mirror.codeberg.branch !== "string")))) ||
    !Array.isArray(items)
  )
    throw Error("Invalid backup");
  return {
    message,
    repo,
    branch,
    provider,
    mirror: mirror ? { ...(mirror.provider && { provider: mirror.provider }), repo: mirror.repo, branch: mirror.branch, ...(mirror.codeberg && { codeberg: { repo: mirror.codeberg.repo, branch: mirror.codeberg.branch } }) } : undefined,
    items: items.map((item) => {
      if (!item || !allowed(item.path)) throw Error("Invalid file");
      const { path, file } = item;
      const meta: Partial<Item> = {};
      if (item.remove !== undefined) {
        if (item.remove !== true) throw Error('Invalid removal');
        meta.remove = true;
      }
      if (item.from !== undefined) {
        if (!allowed(item.from) || item.remove) throw Error('Invalid rename');
        meta.from = item.from;
      }
      if (item.base !== undefined) {
        if (typeof item.base !== 'string' || !/^[a-f0-9]{40,64}$/.test(item.base)) throw Error('Invalid revision');
        meta.base = item.base;
      }
      if (item.mode !== undefined) {
        if (item.mode !== '100644' && item.mode !== '100755') throw Error('Invalid mode');
        meta.mode = item.mode;
      }
      if (!backup && file instanceof Blob) return { ...meta, path, file };
      if (!backup || !("data" in item) || typeof item.data !== "string")
        throw Error("Invalid file");
      const data = item.data;
      return {
        ...meta, path,
        file: new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
      };
    }),
  };
}
