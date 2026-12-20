import {codeberg} from './codeberg';
import { github } from "./github";
import { gitlab } from "./gitlab";
import type { GitProvider } from "./types";
export function getProvider(name: string, token: string): GitProvider {
  if (name === "GitHub") return github(token);
  if (name === "GitLab") return gitlab(token);
  if(name==='Codeberg')return codeberg(token);
  throw Error('Choose a supported provider before connecting.');
}
