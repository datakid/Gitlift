import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAccounts } from "./useAccounts";
import { useDraft } from "./useDraft";
import { contents } from "../core/encode";
import { inspect } from "../core/validate";
import { filterItems } from "../core/ignore";
import { type Item, type Draft } from "../core/draft";
import { backup } from "../ui/files";
import type { Review } from "../providers/types";
import { ProviderError } from "../providers/http";
export const bytes = (n: number) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const themes = ["System", "Light", "Dark"];
const hosts = ["GitHub", "GitLab"];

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
  const { d, patch, ready, log, update } = draft;
  const [pending, ask] = useState<{ text: string; action: () => void }>();
  function confirmAction(title: string, text: string, action: () => void) {
    open(title);
    ask({ text, action });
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
    [note, say] = useState("");
  const [review, compare] = useState<Review[]>(),
    [index, highlight] = useState(0),
    [preview, view] = useState(""),
    [path, rename] = useState(""),
    [selected, select] = useState<Item>(),
    [limit, more] = useState(150);
  const file = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null),
    json = useRef<HTMLInputElement>(null),
    message = useRef<HTMLTextAreaElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef(0);
  const destinations: Draft[] = d.mirror
    ? [d, { ...d, ...d.mirror, provider: "GitLab", mirror: undefined }]
    : [d];
  const current = destinations.find((t) => t.provider === provider) || d;
  const account = accounts[d.provider];
  const changeTarget = (p: string, repo: string, branch: string) =>
    patch(p === d.provider ? { repo, branch } : { mirror: { repo, branch } });
  const [filter, setFilter] = useState("");
  const visible = d.items.filter((item) =>
    item.path.toLowerCase().includes(filter.toLowerCase()),
  );
  useEffect(() => {
    if (!d.items.length) setFilter("");
  }, [d.items.length]);
  const root = d.items[0]?.path.split("/")[0] + "/";
  const canStrip =
    d.items.length > 0 && d.items.every((i) => i.path.startsWith(root));
  const total = d.items.reduce((s, i) => s + i.file.size, 0);
  function notify(text: string) {
    say(text);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => say(""), 5200);
  }
  function open(name = "") {
    ask(undefined);
    if (name !== "File details") {
      select(undefined);
      view("");
    }
    search("");
    highlight(0);
    toggle("");
    warn("");
    secret("");
    show(name);
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("lift-theme", theme);
    } catch {
      /* Private browsing may disable storage. */
    }
  }, [theme]);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLInputElement>(".search input")?.focus();
    } else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!(e.target as Element).closest(".popup")) toggle("");
    };
    document.addEventListener("click", away);
    return () => document.removeEventListener("click", away);
  }, []);
  async function run(title: string, job: () => Promise<void>) {
    if (busy || !ready) return;
    wait(title);
    warn("");
    try {
      await job();
    } catch (e) {
      expire(e);
      const text = e instanceof Error ? e.message : "Could not complete action";
      warn(text);
      notify(text);
    } finally {
      wait("");
    }
  }
  async function add(items: Item[]) {
    setFilter("");
    const valid = await filterItems(items);
    const map = new Map(d.items.map((i) => [i.path, i]));
    let replaced = 0;
    for (const i of valid) {
      if (map.has(i.path)) replaced++;
      map.set(i.path, i);
    }
    const apply = () => {
      patch({ items: [...map.values()] });
      notify(
        `${valid.length} files added${replaced ? `, ${replaced} replaced` : ""}${items.length > valid.length ? `. Skipped ${items.length - valid.length} private or excluded entries.` : ""}`,
      );
    };
    if (replaced) {
      confirmAction(
        "Replace staged files",
        `${replaced} matching ${replaced === 1 ? "path" : "paths"} will be replaced in your local draft. Re-add the original files to undo this. Nothing will be pushed.`,
        apply,
      );
    } else apply();
  }
  function pick(dir = false) {
    open();
    (dir ? folder : file).current?.click();
  }
  function connect(p = d.provider, next = false) {
    choose(p);
    afterLogin(next);
    open("Connect account");
  }
  function repository(p = d.provider) {
    if (!accounts[p]) return connect(p, true);
    choose(p);
    setRepos([]);
    open("Select repository");
    run("Loading repositories", async () => setRepos(await service(p).repos()));
  }
  function branch(t = d) {
    if (!accounts[t.provider] || !t.repo) return repository(t.provider);
    choose(t.provider);
    open("Select branch");
    setBranches([]);
    run("Loading branches", async () =>
      setBranches(await service(t.provider).branches(t.repo)),
    );
  }
  function prepare() {
    if (!d.items.length) return notify("Add files or a folder first.");
    for (const t of destinations) {
      if (!accounts[t.provider] || !t.repo) return repository(t.provider);
      if (!t.branch) return branch(t);
    }
    if (!d.message.trim()) {
      open();
      message.current?.focus();
      return notify("Write a short description of your changes.");
    }
    open("Review push");
    compare(undefined);
    run("Checking files and destinations", async () => {
      await inspect(d);
      compare(
        await Promise.all(
          destinations.map((t) => service(t.provider).review(t)),
        ),
      );
    });
  }
  function push() {
    if (!review) return;
    run("Pushing changes", async () => {
      const data = await contents(d.items, (done) =>
        wait(`Preparing files · ${Math.floor((100 * done) / (total || 1))}%`),
      );
      for (const [i, t] of destinations.entries()) {
        wait(`Pushing to ${t.provider}`);
        try {
          const { url } = await service(t.provider).commit(
            t.repo,
            t.branch,
            {
              expectedHead: review[i].sha,
              message: t.message,
              upserts: t.items.map(({ path }, index) => ({
                path,
                base64: data[index],
              })),
              deletions: [],
            },
            review[i].existing,
          );
          log((old) =>
            [
              {
                url,
                title: t.message,
                target: t.provider + " · " + t.repo + " · " + t.branch,
                date: new Date().toLocaleString(),
              },
              ...old,
            ].slice(0, 100),
          );
        } catch (e) {
          compare(undefined);
          if (i) update(t);
          expire(e);
          throw Error(
            (i ? "GitHub succeeded. Only GitLab remains staged. " : "") +
              t.provider +
              ": " +
              (e instanceof Error ? e.message : "Push failed") +
              " Check the branch before retrying.",
          );
        }
      }
      patch({ items: [], message: "" });
      open("Push successful");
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
    ["Add files", "git add", mod + " O", () => pick()],
    ["Add folder", "git add .", mod + " ⇧ O", () => pick(true)],
    ["Select repository", "git remote", "", () => repository()],
    ["Switch branch", "git switch", "", () => branch()],
    [
      "Write commit message",
      "git commit -m",
      mod + " M",
      () => {
        open();
        message.current?.focus();
      },
    ],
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
  const filtered = commands.filter(([a, b]) => match(a + " " + b));
  const key = useEffectEvent((e: KeyboardEvent) => {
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
        open(modal === "Commands" ? "" : "Commands");
        return;
      }
      if (modal) return;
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
      !(e.target as Element).closest("textarea,input")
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
    busy,
    query,
    search,
    error,
    warn,
    drag,
    hover,
    note,
    review,
    index,
    highlight,
    preview,
    view,
    path,
    rename,
    selected,
    select,
    limit,
    more,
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
    visible,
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
    push,
    exportDraft,
    importDraft,
    match,
    filtered,
    menuButton,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspace>;
