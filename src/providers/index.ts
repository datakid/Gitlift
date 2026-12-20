import { github } from "./github";
import { gitlab } from "./gitlab";
import type { GitProvider } from "./types";
export function getProvider(name: string, token: string): GitProvider {
  if (name === "GitHub") return github(token);
  if (name === "GitLab") return gitlab(token);
  throw Error("Choose GitHub or GitLab before connecting.");
}
