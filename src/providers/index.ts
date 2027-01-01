import {codeberg} from './codeberg';
import { github } from "./github";
import { gitlab } from "./gitlab";
import { confirmed } from "./landing";
import type { GitProvider } from "./types";
export function getProvider(name: string, token: string): GitProvider {
  if (name === "GitHub") return confirmed(github(token));
  if (name === "GitLab") return confirmed(gitlab(token));
  if(name==='Codeberg')return confirmed(codeberg(token));
  throw Error('Choose a supported provider before connecting.');
}
