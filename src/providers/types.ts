import type { ChangeSet } from "../core/commit";
import type { Draft } from "../core/draft";
export type Account = { provider: string; token: string; user: string };
export type Repo = { name: string; branch: string };
export type Entry = { path: string; sha: string; mode: string };
export type Review = { sha: string | null; existing: Set<string> };
export interface GitProvider {
  login(): Promise<string>;
  repos(): Promise<Repo[]>;
  branches(repo: string): Promise<string[]>;
  head(repo: string, branch: string): Promise<string | null>;
  tree(repo: string, ref: string, dir?: string): Promise<Entry[]>;
  review(d: Draft): Promise<Review>;
  commit(
    repo: string,
    branch: string,
    changes: ChangeSet,
    existing: ReadonlySet<string>,
  ): Promise<{ url: string; sha: string }>;
}
