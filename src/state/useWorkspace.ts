import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAccounts } from "./useAccounts";
import { useDraft } from "./useDraft";
import { contents } from "../core/encode";
import { inspect } from "../core/validate";
import { filterItems } from "../core/ignore";
import { describe, put } from "../core/changes";
import { joinMessage, splitMessage } from "../core/commit";
import { loadRepos, repoMemory } from "../providers/trees";
import { nameOf } from "../core/explorer";
import { type Item, type Draft } from "../core/draft";
import { backup } from "../ui/files";
import {plan,type Plan} from '../core/plan';
import {SecretWarning} from '../core/validate';
import { ProviderError, detailLine, needsReview } from "../providers/http";
import { Interrupted, begin, checkStopped, end } from "../core/net";
import { landed, openBranch, openRequest, uncertain, type Arrived } from "../providers/landing";
import type { Gate, Pitch } from "../providers/types";
export const bytes = (n: number) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const themes = ["System", "Light", "Dark"];
const hosts = ['GitHub','GitLab','Codeberg'];
export type Page = 'Files'|'Changes'|'History'|'Branches';
export type Step = { label: string; danger?: boolean; action: (value: string, note: string) => void };
export type Pending = { text: string; field?: { label: string; value: string; optional?: boolean }; note?: string; main: Step; other?: Step };

export type Hit = { path: string; folder: boolean; go: () => void };

export const idle = () => ({
  dirty: false,
  frozen: false,
  folder: '',
  home: () => {},
  close: () => {},
  base: (_path: string): string | undefined => undefined,
  find: (_query: string): Hit[] => [],
});

export function reviewBranch(message: string, at = Date.now()) {
  const slug =
    message
      .trim()
      .split("\n")[0]
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32)
      .replace(/-+$/g, "") || "changes";
  const now = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `lift/${slug}-${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}
export function reviewPitch(message: string, at = Date.now()): Pitch {
  const clean = message.trim();
  const { title, description } = splitMessage(clean);
  return {
    source: reviewBranch(clean, at),
    title: title.trim() || "Changes",
    description,
  };
}
export async function sendForReview(
  steps: {
    createBranch: (source: string, from: string) => Promise<void>;
    commit: (source: string) => Promise<unknown>;
    openProposal: (pitch: Pitch) => Promise<string>;
  },
  pitch: Pitch,
  head: string,
) {
  await steps.createBranch(pitch.source, head);
  await steps.commit(pitch.source);
  return steps.openProposal(pitch);
}
export function useWorkspace() {
  const auth = useAccounts();
  const {
    accounts,
    login,
    choose,
    secret,
    afterLogin,
    setRepos,
    setBranches,
    service,
    provider,
  } = auth;
  const draft = useDraft(choose);
  const { d, patch, ready, log, update, change, jump, trail } = draft;
  const [page, navigate] = useState<Page>('Files');
  const [pending, ask] = useState<Pending>();
  function prompt(title: string, next: Pending) {
    open(title);
    ask(next);
  }
  function confirmAction(title: string, text: string, action: () => void) {
    prompt(title, { text, main: { label: title, action } });
  }
  function expire(e: unknown) {
    if (e instanceof ProviderError && e.status === 401) {
      login((old) => {
        const next = { ...old };
        delete next[e.provider];
        return next;
      });
      setRepos([]);
      setBranches([]);
      connect(e.provider);
    }
  }
  const [theme, style] = useState(() => {
    try {
      return localStorage.getItem("lift-theme") || "System";
    } catch {
      return "System";
    }
  });
  const [menu, toggle] = useState(""),
    [modal, show] = useState(""),
    [busy, wait] = useState(""),
    [query, search] = useState(""),
    [error, warn] = useState(""),
    [drag, hover] = useState(false),
    [note, say] = useState(""),
    [undoable, offer] = useState(false);
  const explorer=useRef(idle());
  function canLeaveEditor(){
    if(!explorer.current.dirty)return true;
    notify('Save your edits or go back to discard them first.');
    return false;
  }
  const checked=useRef(new WeakMap<Blob,string>());
  const [warning,flag]=useState<SecretWarning>();
  const [revision,refresh]=useState(0);
  const [review, compare] = useState<Plan[]>(),
    [index, highlight] = useState(0);
  const [gate, setGate] = useState<Gate>();
  const file = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null),
    json = useRef<HTMLInputElement>(null),
    message = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef(0);
  const ticket = useRef(0);
  const destinations: Draft[] = d.mirror
    ? [d, { ...d, repo: d.mirror.repo, branch: d.mirror.branch, provider: d.provider === 'GitHub' ? 'GitLab' : 'Codeberg', mirror: undefined },
       ...(d.mirror.codeberg ? [{ ...d, ...d.mirror.codeberg, provider: 'Codeberg', mirror: undefined }] : [])]
    : [d];
  const current = destinations.find((t) => t.provider === provider) || d;
  const account = accounts[d.provider];
  const changeTarget = (p: string, repo: string, branch: string) =>
    patch(p === d.provider ? { repo, branch } : p === 'Codeberg' && d.mirror?.codeberg
      ? { mirror: { ...d.mirror, codeberg: { repo, branch } } }
      : { mirror: { ...d.mirror, repo, branch } });
  const [filter, setFilter] = useState("");
  useEffect(() => {
    if (!d.items.length) setFilter("");
  }, [d.items.length]);
  const root = d.items[0]?.path.split("/")[0] + "/";
  const canStrip =
    d.items.length > 0 && d.items.every((i) => !i.remove && !i.from && !i.base && i.path.startsWith(root));
  const total = d.items.reduce((s, i) => s + i.file.size, 0);
  function stage(items: Item[], label: string, extra = '') {
    change(items, label);
    notify(label + '.' + extra, true);
  }
  function travel(to: number) {
    if (!canLeaveEditor()) return;
    if (!jump(to)) return;
    explorer.current.close();
    say('');
  }
  const undo = () => travel(trail.at - 1);
  const redo = () => travel(trail.at + 1);
  function compose() {
    if (!canLeaveEditor()) return;
    open();
    navigate('Changes');
    window.setTimeout(() => message.current?.focus(), 60);
  }
  function notify(text: string, undo = false) {
    say(text);
    offer(undo);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => say(""), 5200);
  }
  function open(name = "") {
    ask(undefined);
    search("");
    highlight(0);
    toggle("");
    warn("");
    secret("");
    setGate(undefined);
    show(name);
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("lift-theme", theme);
    } catch {

    }
  }, [theme]);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      const field = dialog.current?.querySelector<HTMLInputElement>(".search input, input[data-field]");
      field?.focus();
      if (field?.dataset.field === "Path") {
        const from = field.value.lastIndexOf("/") + 1;
        const dot = field.value.lastIndexOf(".");
        field.setSelectionRange(from, dot > from ? dot : field.value.length);
      }
    } else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!(e.target as Element).closest(".popup")) toggle("");
    };
    document.addEventListener("click", away);
    return () => document.removeEventListener("click", away);
  }, []);
  const task = useRef<AbortController | undefined>(undefined);
  const stop = () => task.current?.abort();
  async function run(title: string, job: () => Promise<void>) {
    if (busy || task.current || !ready) return;
    const mine = (task.current = begin());
    wait(title);
    warn("");
    try {
      await job();
    } catch (e) {
      expire(e);
      const text =
        (e instanceof Error ? e.message : "Could not complete action") +
        detailLine(e);
      warn(text);
      notify(text);
    } finally {
      end(mine);
      task.current = undefined;
      wait("");
    }
  }
  const [writing, hold] = useState(false);
  useEffect(() => {
    if (!writing) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [writing]);
  async function add(items: Item[]) {
    if (!items.length) return;
    if (explorer.current.frozen) throw Error('Go back to now before adding files.');
    setFilter("");
    const valid = await filterItems(items);
    if (!valid.length) throw Error('Those files are private or excluded, so nothing was added.');
    const skipped = items.length - valid.length;
    stage(
      put(d.items, valid),
      valid.length === 1 ? 'Uploaded ' + nameOf(valid[0].path) : `Uploaded ${valid.length} files`,
      skipped ? ` Skipped ${skipped} private or excluded.` : '',
    );
    if (!accounts[d.provider] || !d.repo) navigate('Changes');
  }
  function pick(dir = false) {
    open();
    (dir ? folder : file).current?.click();
  }
  function connect(p = d.provider, next = false) {
    ticket.current++;
    choose(p);
    auth.retain(false);
    afterLogin(next);
    open("Connect account");
  }
  function repository(p = d.provider) {
    if(!canLeaveEditor())return;
    if (!accounts[p]) return connect(p, true);
    choose(p);
    const mine = ++ticket.current;
    const cached = repoMemory(p);
    const load = () => loadRepos(p, () => service(p).repos());
    setRepos(cached || []);
    open("Select repository");
    if (!cached) {
      run("Loading repositories", async () => setRepos(await load()));
      return;
    }
    void load()
      .then((rows) => {
        if (mine === ticket.current) setRepos(rows);
      })
      .catch((e) => {
        if (mine === ticket.current) expire(e);
      });
  }
  function branch(t = d) {
    if(!canLeaveEditor())return;
    if (!accounts[t.provider] || !t.repo) return repository(t.provider);
    choose(t.provider);
    open("Select branch");
    setBranches([]);
    run("Loading branches", async () =>
      setBranches(await service(t.provider).branches(t.repo)),
    );
  }
  const [snapshot,rememberStatus]=useState<{draft:Draft;revision:number;labels:Map<Item,string>}>();
  const same=(old:Draft)=>old.items===d.items&&old.provider===d.provider&&old.repo===d.repo&&old.branch===d.branch&&old.mirror===d.mirror;
  const statuses=snapshot&&same(snapshot.draft)&&snapshot.revision===revision?snapshot.labels:undefined;
  function prepare(){
    if(!canLeaveEditor())return;
    checkFiles(false);
  }
  function checkFiles(statusOnly:boolean) {
    if (!d.items.length) return notify("Add files or a folder first.");
    for (const t of destinations) {
      if (!accounts[t.provider] || !t.repo) return repository(t.provider);
      if (!t.branch) return branch(t);
    }
    const {title,description}=splitMessage(d.message);
    const text=title.trim()?d.message:joinMessage(describe(d.items),description);
    if(!statusOnly){
      if(text!==d.message)patch({message:text});
      open("Review push");
    }
    rememberStatus(undefined);
    compare(undefined);
    run("Checking files and destinations", async () => {
      flag(undefined);
      try { await inspect(statusOnly?d:{...d,message:text},checked.current); }
      catch(e){ if(e instanceof SecretWarning) flag(e); throw e; }
      const plans=await Promise.all(destinations.map(t=>plan(t,service(t.provider))));
      const labels=new Map<Item,string>();
      d.items.forEach((item,i)=>labels.set(item,plans.map((p,j)=>{
        const row=p.rows[i];
        return (d.mirror?destinations[j].provider+': ':'')+row.status+(row.conflict?' · conflict':'');
      }).join(' · ')));
      rememberStatus({draft:d,revision,labels});
      if(!statusOnly){
        compare(plans);
        setGate(d.mirror ? undefined : await ruleGate(d));
      }
    });
  }
  async function ruleGate(t: Draft): Promise<Gate | undefined> {
    const api = service(t.provider);
    if (!api.gate) return undefined;
    try {
      return await api.gate(t.repo, t.branch);
    } catch {
      return "unknown";
    }
  }
  const [proposalUrl,link]=useState('');
  async function movedReview(t:Draft,previous:Plan){
    const next=await plan(t,service(t.provider),previous);
    refresh(n=>n+1);
    return next;
  }
  // Plans whose commit may have arrived without a reply. The next push looks for it first.
  const unsure=useRef(new WeakSet<Plan>());
  // Review branches this session created or may have created, so a retry can continue on them.
  const started=useRef(new Set<string>());
  const [unopened,setUnopened]=useState<{provider:string;repo:string;branch:string;pitch:Pitch}>();
  const sentBy=(t:Draft,p:Plan)=>({expectedHead:p.sha,message:t.message,upserts:p.upserts,deletions:p.deletions});
  async function send(t:Draft,p:Plan,target:string){
    const mine=task.current;
    // Parallel workers can report after the action ended, which must not lock the screen again.
    const tell=(text:string)=>{if(mine&&task.current===mine)wait(text);};
    const data=await contents(p.upserts,done=>{checkStopped();tell(`Preparing ${t.provider} · ${bytes(done)}`);});
    checkStopped();
    tell(`Pushing to ${t.provider}`);
    hold(true);
    try{
      const {url}=await service(t.provider).commit(t.repo,target,{
        expectedHead:p.sha,
        message:t.message,
        upserts:p.upserts.map(({path,from,file,mode},i)=>({path,base64:data[i],file,mode:mode||p.modes?.get(from||path)})),
        deletions:p.deletions,
      },p.existing,text=>tell(`Pushing to ${t.provider} · ${text}`));
      unsure.current.delete(p);
      record(t,target,url);
    }catch(e){
      if(e instanceof Interrupted)unsure.current.add(p);
      throw e;
    }finally{hold(false);}
  }
  function record(t:Draft,target:string,url:string){
    log(old=>[{url,title:splitMessage(t.message).title,target:`${t.provider} · ${t.repo} · ${target}`,date:new Date().toLocaleString()},...old].slice(0,100));
  }
  async function commitNow(items:Item[],text:string,rest:Item[]){
    const draft:Draft={...d,mirror:undefined,items,message:text};
    await inspect(draft,checked.current);
    const ready=await plan(draft,service(d.provider));
    if(ready.rows.some(row=>row.conflict))throw Error('Someone changed this on the branch since you opened it. Refresh, then try again.');
    if(!ready.changes.length)throw Error('Nothing changed, so there is nothing to save.');
    await send(draft,ready,d.branch);
    patch({items:rest});
    refresh(n=>n+1);
    notify(`Committed to ${d.branch}.`);
  }
  function finish(){
    refresh(n=>n+1);
    patch({items:[],message:""});
    open('Push successful');
  }
  const unfinished=(e:Interrupted,host:string)=>e.sent
    ?`${e.stopped?'Stopped':'Connection lost'} before ${host} confirmed the commit. Your changes and review are still here. Push again and GitLift will first check whether it arrived.`
    :e.message;
  async function propose(t:Draft,p:Plan,pitch:Pitch){
    const api=service(t.provider);
    const key=JSON.stringify([t.provider,t.repo,pitch.source]);
    const resume=started.current.has(key);
    let created=false,committed=false,found:Arrived|undefined;
    try{
      link(await sendForReview({
        createBranch:async(source,from)=>{
          try{found=await openBranch(api,t.repo,source,from,sentBy(t,p),resume);}
          catch(e){if(uncertain(e))started.current.add(key);throw e;}
          started.current.add(key);
          created=true;
        },
        commit:async source=>{
          if(found)record(t,source,found.url);
          else if(p.changes.length)await send(t,p,source);
          committed=true;
          setUnopened({provider:t.provider,repo:t.repo,branch:t.branch,pitch});
          finish();
        },
        openProposal:next=>openRequest(api,t.repo,t.branch,next),
      },pitch,p.sha!));
      setUnopened(undefined);
    }catch(e){
      expire(e);
      if(committed)throw Error(`Committed on ${pitch.source}, but the request into ${t.branch} was not confirmed. Try opening it again.`+detailLine(e));
      const why=e instanceof Interrupted?unfinished(e,t.provider):e instanceof Error?e.message:'Push failed';
      throw Error((created?`Created ${pitch.source}. Send again to continue on it. `:'')+why+detailLine(e));
    }
  }
  function openAgain(){
    if(!unopened)return;
    const {provider:host,repo,branch:target,pitch}=unopened;
    if(!accounts[host])return connect(host);
    run('Opening request',async()=>{
      link(await openRequest(service(host),repo,target,pitch,true));
      setUnopened(undefined);
    });
  }
  function push(pitch?:Pitch) {
    if (!review) return;
    run("Pushing changes", async () => {
      link('');
      setUnopened(undefined);
      if(!splitMessage(d.message).title.trim())throw Error('Add a commit title first.');
      await inspect({...d,items:[]});
      if(pitch){
        if(d.mirror||!review[0].sha||!pitch.title.trim()||!pitch.source.trim()) throw Error('Choose one initialized repository, a new branch and a title.');
        await inspect({...d,items:[],message:pitch.title+'\n'+pitch.description});
      }
      const arrived:(Arrived|undefined)[]=[];
      for(const [i,t] of destinations.entries()) {
        if(await service(t.provider).head(t.repo,t.branch)!==review[i].sha){
          const found=unsure.current.has(review[i])?await landed(service(t.provider),t.repo,t.branch,sentBy(t,review[i])):undefined;
          if(found&&found!=='changed'){arrived[i]=found;continue;}
          const next=await Promise.all(destinations.map((target,j)=>movedReview(target,review[j])));
          compare(next);
          throw Error(`${t.provider} branch changed. Latest differences loaded. Review before confirming again.`);
        }
      }
      if(pitch&&!arrived[0])return propose(destinations[0],review[0],pitch);
      for (const [i, t] of destinations.entries()) {
        const found=arrived[i];
        if(found){record(t,t.branch,found.url);continue;}
        try {
          if (!review[i].changes.length) continue;
          await send(t, review[i], t.branch);
        } catch (e) {
          expire(e);
          if (destinations.length === 1 && needsReview(e)) {
            setGate("review");
            throw Error(`${t.branch} only accepts reviewed changes. Nothing was lost.`+detailLine(e));
          }
          const pending = i ? `Still staged: ${destinations.slice(i).map(target => target.provider).join(', ')}. Earlier destinations completed. ` : '';
          if (i) update({ ...t, mirror: destinations[i+1] ? { provider: "Codeberg", repo: destinations[i+1].repo, branch: destinations[i+1].branch } : undefined });
          if(e instanceof Interrupted){
            if(i)compare(review.slice(i));
            throw Error(pending+unfinished(e,t.provider));
          }
          compare(undefined);
          if(e instanceof Error&&e.message.includes('Branch changed')){
            try {
              const next=await movedReview(t,review[i]);
              compare([next,...review.slice(i+1)]);
            } catch(refreshError) {
              expire(refreshError);
              throw Error(pending+'Branch changed. Draft kept. '+(refreshError instanceof Error?refreshError.message:'Refresh the repository and review again.'));
            }
          }
          throw Error(
            pending +
              t.provider +
              ": " +
              (e instanceof Error ? e.message : "Push failed") +
              detailLine(e) +
              " Check the branch before retrying.",
          );
        }
      }
      finish();
    });
  }
  function exportDraft() {
    confirmAction(
      "Export JSON",
      "This unencrypted backup includes your staged files, message and destinations, but not your connection tokens or push history. Keep it somewhere private.",
      () => run("Preparing backup", () => backup(d)),
    );
  }
  function importDraft() {
    open();
    json.current?.click();
  }
  const commands: [string, string, string, () => void][] = [
    ["Go to files", "git ls-files", "", () => { open(); if (canLeaveEditor()) navigate('Files'); }],
    ["Go to changes", "git status", "", () => { open(); if (canLeaveEditor()) navigate('Changes'); }],
    ["Add files", "git add", mod + " O", () => pick()],
    ["Add folder", "git add .", mod + " ⇧ O", () => pick(true)],
    ["Select repository", "git remote", "", () => repository()],
    ["Switch branch", "git switch", "", () => branch()],
    [
      "Write commit message",
      "git commit -m",
      mod + " M",
      compose,
    ],
    ["Undo last step", "", mod + " Z", () => { open(); undo(); }],
    ["Redo step", "", mod + " ⇧ Z", () => { open(); redo(); }],
    ["Review & push", "git push", mod + " ↵", prepare],
    ["Push history", "git log", "", () => open("Push history")],
    ["Export session", "", mod + " S", exportDraft],
    ["Restore session", "", "", importDraft],
    ["Clear draft", "git reset", "", () => open("Clear draft")],
    [
      account ? "Manage account" : "Connect account",
      "",
      "",
      () => (account ? open("Account") : connect()),
    ],
    [
      "Change theme",
      "",
      "",
      () => {
        style(themes[(themes.indexOf(theme) + 1) % 3]);
        open();
      },
    ],
    ["Help & privacy", "", "?", () => open("Help & privacy")],
  ];
  const match = (s: string) => s.toLowerCase().includes(query.toLowerCase());
  const found: typeof commands = modal === "Find anything" && query.trim()
    ? explorer.current.find(query).map(({ path, folder, go }) => [path, folder ? "folder" : "file", "", () => {
        open();
        if (!canLeaveEditor()) return;
        navigate("Files");
        go();
      }])
    : [];
  const filtered = [...commands.filter(([a, b]) => match(a + " " + b)), ...found];
  const key = useEffectEvent((e: KeyboardEvent) => {
    if((e.target as Element).closest?.('.cm-editor'))return;
    if (e.key === "Escape") {
      toggle("");
      if (!busy) open();
      return;
    }
    if (busy || !ready) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === "k") {
        e.preventDefault();
        open(modal === "Find anything" ? "" : "Find anything");
        return;
      }
      if (modal) return;
      if (k === "z" && (e.target as Element).closest?.('textarea,input:not([type=checkbox])')) return;
      const cmd = commands.find(
        (c) =>
          c[2] ===
          mod +
            " " +
            (e.shiftKey ? "⇧ " : "") +
            (k === "enter" ? "↵" : k.toUpperCase()),
      );
      if (cmd) {
        e.preventDefault();
        cmd[3]();
      }
    } else if (
      k === "?" &&
      !modal &&
      !(e.target as Element).closest('textarea,input,[contenteditable]')
    )
      open("Help & privacy");
  });
  useEffect(() => {
    const handle = (e: KeyboardEvent) => key(e);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  const menuButton = (s: string) => () => toggle(menu === s ? "" : s);
  return {
    ...draft,
    ...auth,
    explorer,canLeaveEditor,page,navigate,prompt,commitNow,
    stage,travel,undo,redo,undoable,
    mod,
    themes,
    hosts,
    pending,
    confirmAction,
    theme,
    style,
    menu,
    toggle,
    modal,
    busy, stop, unopened, openAgain,
    query,
    search,
    error,
    warn,
    drag,
    hover,
    note,
    review, proposalUrl, warning, checked, revision, refresh, expire,
    index,
    highlight,
    file,
    folder,
    json,
    message,
    dialog,
    destinations,
    current,
    changeTarget,
    filter,
    setFilter,
    root,
    canStrip,
    total,
    notify,
    open,
    run,
    add,
    pick,
    connect,
    repository,
    branch,
    prepare,
    gate,
    statuses,
    checkStatus:()=>checkFiles(true),
    push,
    exportDraft,
    importDraft,
    match,
    filtered,
    menuButton,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
