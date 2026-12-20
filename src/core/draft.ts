import { allowed } from "./validate";
export type Item = { path: string; file: Blob; remove?: true; from?: string; base?: string };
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
