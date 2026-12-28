import type { ChangeSet } from "../core/commit";
import type { Draft } from "../core/draft";
export type Account = { provider: string; token: string; user: string; remember?:boolean };
export type Repo = { name: string; branch: string };
export type Entry = { path: string; sha: string; mode: string; size?: number };
export type Review = { sha: string | null; existing: Set<string>; blobs: Map<string,string>; modes?: Map<string,string> };
export type Proposal={description?:string;checks?:string;id:number;title:string;source:string;target:string;sha:string;state:string;url:string};
export type Pitch={source:string;title:string;description:string};
export type Decision='merge'|'squash'|'close';
export type Gate='open'|'review'|'unknown';
export type BranchInfo={name:string;sha?:string;title?:string;author?:string;date?:string;canPush?:boolean;request?:{number:number;title:string;url:string}};
export type BranchPage={branches:BranchInfo[];after?:string};
export type Revision={sha:string;parents:string[];title:string;body?:string;date:string;author:string;url:string};
export type Difference={path:string;before?:Entry;after?:Entry};
export interface GitProvider {
  revertCommit?(repo:string,branch:string,sha:string,head:string):Promise<string>;
  gate?(repo:string,branch:string):Promise<Gate>;
  commits(repo:string,branch:string,page:number,path?:string):Promise<Revision[]>;
  compare(repo:string,base:string,head:string):Promise<Difference[]>;
  createBranch(repo:string,name:string,fromSha:string):Promise<void>;
  openProposal(repo:string,target:string,pitch:Pitch):Promise<string>;
  proposals(repo:string):Promise<Proposal[]>;
  proposal(repo:string,id:number):Promise<Proposal>;
  decide(repo:string,proposal:Proposal,decision:Decision):Promise<void>;
  readBlob(repo:string, sha:string):Promise<Blob>;
  child(entry:Entry, root:string):string;
  login(): Promise<string>;
  repos(): Promise<Repo[]>;
  branches(repo: string): Promise<string[]>;
  branchList?(repo: string, after?: string): Promise<BranchPage>;
  head(repo: string, branch: string): Promise<string | null>;
  tree(repo: string, ref: string, dir?: string): Promise<Entry[]>;
  all(repo: string, ref: string): Promise<Entry[] | null>;
  review(d: Draft): Promise<Review>;
  commit(
    repo: string,
    branch: string,
    changes: ChangeSet,
    existing: ReadonlySet<string>,
    progress?: (text: string) => void,
  ): Promise<{ url: string; sha: string }>;
}
