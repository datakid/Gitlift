import { useEffect, useRef, useState } from "react";
import { get, set } from "idb-keyval";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  File,
  FilePlus2,
  Files,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  History,
  Keyboard,
  LoaderCircle,
  LockKeyhole,
  Monitor,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  Unplug,
  Upload,
  X,
  BookMarked,
  UserRoundPlus,
  Layers,
  FolderPlus,
  Link2,
  WandSparkles,
  PanelTop,
  HardDrive,
} from "lucide-react";
import {
  contents,
  inspect,
  filterItems,
  allowed,
  backup,
  dropped,
  empty,
  restore,
  type Draft,
  type Item,
} from "./files";
import { client, type Account, type Repo } from "./api";
import plane from "./plane.webp";

type Log = { url: string; title: string; target: string; date: string };
type Review = { sha: string; existing: Set<string> };
const bytes = (n: number) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const themes = ["System", "Light", "Dark"];
const hosts = ["GitHub", "GitLab"];
function Mark({ name }: { name: string }) {
  if (name === "Both") return <Layers />;
  return name === "GitHub" ? (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .6a11.7 11.7 0 0 0-3.7 22.8c.6.1.8-.25.8-.57v-2.17c-3.26.7-3.95-1.38-3.95-1.38-.53-1.35-1.3-1.7-1.3-1.7-1.05-.73.08-.71.08-.71 1.17.08 1.8 1.21 1.8 1.21 1.04 1.8 2.74 1.28 3.4.98.1-.76.41-1.28.75-1.57-2.6-.3-5.33-1.3-5.33-5.8 0-1.28.46-2.33 1.2-3.15-.12-.3-.52-1.5.12-3.1 0 0 .98-.32 3.22 1.2a11 11 0 0 1 5.85 0c2.24-1.52 3.22-1.2 3.22-1.2.64 1.6.24 2.8.12 3.1.75.82 1.2 1.87 1.2 3.15 0 4.5-2.74 5.5-5.35 5.8.43.36.8 1.08.8 2.18v3.16c0 .32.21.68.81.57A11.7 11.7 0 0 0 12 .6" />
    </svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path
        fill="#e24329"
        d="M12 23 1.3 15Q0 14 .6 11L4 1Q4.5 0 5 1l3.1 8h7.8L19 1q.5-1 1 0l3.4 10q.6 3-.7 4Z"
      />
      <path
        fill="#fc6d26"
        d="M12 23 8.1 9 .6 11q-.6 3 .7 4zm0 0 3.9-14 7.5 2q.6 3-.7 4Z"
      />
      <path
        fill="#fca326"
        d="M12 23 .6 11q-.6 3 .7 4zm0 0 11.4-12q.6 3-.7 4Z"
      />
    </svg>
  );
}
function App() {
  const [d, update] = useState<Draft>(empty),
    [ready, init] = useState(false),
    [saved, save] = useState("Loading"),
    [logs, log] = useState<Log[]>([]);
  const [accounts, login] = useState<Record<string, Account>>({}),
    [follow, afterLogin] = useState(false),
    [repos, setRepos] = useState<Repo[]>([]),
    [branches, setBranches] = useState<string[]>([]);
  const [provider, choose] = useState("GitHub"),
    [token, secret] = useState(""),
    [theme, style] = useState(
      () => localStorage.getItem("lift-theme") || "System",
    );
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
  const patch = (p: Partial<Draft>) => update((old) => ({ ...old, ...p }));
  const destinations: Draft[] = d.mirror
    ? [d, { ...d, ...d.mirror, provider: "GitLab", mirror: undefined }]
    : [d];
  const current = destinations.find((t) => t.provider === provider) || d;
  const account = accounts[d.provider];
  const service = (p: string) => client(p, accounts[p].token);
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
    let active = true;
    get("gitlift-v1")
      .then((data) => {
        if (active && data) {
          update(data.d);
          choose(data.d.provider);
          log(data.logs);
        }
      })
      .catch(() => save("Storage unavailable"))
      .finally(() => active && init(true));
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    save("Saving…");
    const t = setTimeout(
      () =>
        set("gitlift-v1", { d, logs })
          .then(() => active && save("Saved locally"))
          .catch(() => active && save("Not saved")),
      180,
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [ready, d, logs]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("lift-theme", theme);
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
    patch({ items: [...map.values()] });
    notify(
      `${valid.length} files added${replaced ? `, ${replaced} replaced` : ""}${items.length > valid.length ? `. Skipped ${items.length - valid.length} private or excluded entries.` : ""}`,
    );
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
          const url = await service(t.provider).push(
            t,
            review[i].sha,
            review[i].existing,
            data,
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
    open();
    run("Preparing backup", async () => backup(d));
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
  useEffect(() => {
    function key(e: KeyboardEvent) {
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
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const menuButton = (s: string) => () => toggle(menu === s ? "" : s);
  const Theme = theme === "Dark" ? Moon : Sun;
  const searchBox = (
    <label className="search">
      <Search />
      <input
        autoFocus
        placeholder="Search…"
        value={query}
        onChange={(e) => {
          search(e.target.value);
          highlight(0);
        }}
        onKeyDown={(e) => {
          if (modal !== "Commands") return;
          if (e.key === "Enter") filtered[index]?.[3]();
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            const next = Math.max(
              0,
              Math.min(
                filtered.length - 1,
                index + (e.key === "ArrowDown" ? 1 : -1),
              ),
            );
            highlight(next);
            document
              .getElementById("cmd" + next)
              ?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
    </label>
  );
  const history = (
    modal === "Push successful" ? logs.slice(0, destinations.length) : logs
  ).map((l) => (
    <a
      className="history"
      key={l.url}
      href={
        /^https:\/\/(github\.com|gitlab\.com)\//.test(l.url) ? l.url : undefined
      }
      target="_blank"
      rel="noreferrer"
    >
      <span>
        {l.title}
        <small>
          {l.target} · {l.date}
        </small>
      </span>
      <ArrowUpRight />
    </a>
  ));
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        if (!modal && !busy) hover(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) hover(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        hover(false);
        if (!modal)
          run("Reading files", async () => add(await dropped(e.dataTransfer)));
      }}
    >
      <div inert={!ready || !!busy}>
        <header>
          <nav>
            <div className="brand">
              <img src="./lift.svg" alt="" />
              GitLift
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <button
                className="commands"
                onClick={() => open("Commands")}
                title="Commands"
              >
                <Terminal />
                <span>Commands</span>
                <kbd>{mod} K</kbd>
              </button>
              <div className="popup">
                <button
                  aria-label="Theme"
                  title={"Theme: " + theme}
                  onClick={menuButton("theme")}
                >
                  <Theme />
                </button>
                {menu === "theme" && (
                  <aside>
                    {themes.map((t, i) => {
                      const Icon = [Monitor, Sun, Moon][i];
                      return (
                        <button
                          key={t}
                          onClick={() => {
                            style(t);
                            toggle("");
                          }}
                        >
                          <Icon />
                          {t}
                          {theme === t && <Check className="ml-auto" />}
                        </button>
                      );
                    })}
                  </aside>
                )}
              </div>
              <i />
              <button
                className="black"
                onClick={() =>
                  Object.keys(accounts).length ? open("Account") : connect()
                }
              >
                {Object.keys(accounts).length ? (
                  <>
                    <Link2 />
                    {Object.keys(accounts).length === 2
                      ? "Accounts"
                      : Object.values(accounts)[0].user}
                  </>
                ) : (
                  <>
                    <UserRoundPlus />
                    Connect account
                  </>
                )}
              </button>
            </div>
          </nav>
        </header>
        <main>
          <section className="heading">
            <div className="flex items-center gap-4">
              <h1>Workspace</h1>
              <button className="status" onClick={() => open("Local storage")}>
                <b className={saved === "Saved locally" ? "ok" : ""} />
                {saved}
              </button>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => open("Push history")}>
                <History />
                History
              </button>
              <div className="popup">
                <button className="outlineBtn" onClick={menuButton("session")}>
                  <PanelTop />
                  Session
                  <ChevronDown />
                </button>
                {menu === "session" && (
                  <aside>
                    <button onClick={exportDraft}>
                      <Download />
                      Export JSON
                    </button>
                    <button onClick={importDraft}>
                      <Upload />
                      Restore JSON
                    </button>
                    <button onClick={() => open("Local storage")}>
                      <HardDrive />
                      Local storage
                    </button>
                    <button onClick={() => open("Clear draft")}>
                      <Trash2 />
                      Clear draft
                    </button>
                  </aside>
                )}
              </div>
            </div>
          </section>
          <div className="workspace">
            <section className="card left">
              <div className="bar">
                <h2>
                  <Files />
                  Staged files <span className="count">{d.items.length}</span>
                </h2>
                <div className="popup">
                  <button className="outlineBtn" onClick={menuButton("add")}>
                    <Plus />
                    Add files
                    <ChevronDown />
                  </button>
                  {menu === "add" && (
                    <aside>
                      <button onClick={() => pick()}>
                        <FilePlus2 />
                        Browse files
                      </button>
                      <button onClick={() => pick(true)}>
                        <FolderOpen />
                        Add folder
                      </button>
                    </aside>
                  )}
                </div>
              </div>
              {d.items.length === 0 || drag ? (
                <div className={"drop " + (drag ? "drag" : "")}>
                  <img src={plane} alt="" />
                  <h3>
                    {drag ? "Drop to add files" : "Drop files or folders here"}
                  </h3>
                  <div className="browse">
                    <button className="outlineBtn" onClick={() => pick()}>
                      <FilePlus2 />
                      Browse files
                    </button>
                    <button className="outlineBtn" onClick={() => pick(true)}>
                      <FolderPlus />
                      Add folder
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {(d.items.length > 6 || filter) && (
                    <label className="search mx-5 mt-2">
                      <Search />
                      <input
                        placeholder="Filter staged files…"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                      />
                    </label>
                  )}
                  {canStrip && (
                    <button
                      className="mx-4 mt-3 text-xs"
                      onClick={() => {
                        if (
                          confirm(
                            `Remove “${root}” from all staged paths? This places its contents directly in the repository.`,
                          )
                        )
                          patch({
                            items: d.items.map((i) => ({
                              ...i,
                              path: i.path.slice(root.length),
                            })),
                          });
                      }}
                    >
                      <FolderOpen />
                      Use folder contents only
                    </button>
                  )}
                  <div className="list">
                    {visible.slice(0, limit).map((item) => (
                      <div className="row" key={item.path}>
                        <button
                          onClick={async () => {
                            select(item);
                            rename(item.path);
                            open("File details");
                            view("");
                            const text = await item.file.slice(0, 50000).text();
                            view(text.includes("\0") ? "Binary file" : text);
                          }}
                        >
                          <File />
                          <span>{item.path}</span>
                        </button>
                        <small>{bytes(item.file.size)}</small>
                        <button
                          aria-label={"Remove " + item.path}
                          onClick={() =>
                            patch({ items: d.items.filter((i) => i !== item) })
                          }
                        >
                          <X />
                        </button>
                      </div>
                    ))}
                    {!visible.length && (
                      <p className="p-4">No matching files</p>
                    )}
                    {visible.length > limit && (
                      <button onClick={() => more(limit + 150)}>
                        Load more
                      </button>
                    )}
                  </div>
                  <div className="summary">
                    {bytes(total)} · {d.items.length} files
                    <button onClick={() => open("Clear draft")}>
                      Clear draft
                    </button>
                  </div>
                </>
              )}
            </section>
            <section className="card right">
              <div className="bar">
                <h2>
                  <GitCommitHorizontal />
                  Commit & push
                </h2>
              </div>
              <div className="fields">
                <div
                  className="switch providers"
                  role="group"
                  aria-label="Push destination"
                >
                  {[...hosts, "Both"].map((p) => (
                    <button
                      key={p}
                      aria-pressed={(d.mirror ? "Both" : d.provider) === p}
                      className={
                        (d.mirror ? "Both" : d.provider) === p ? "active" : ""
                      }
                      onClick={() => {
                        const primary = p === "Both" ? "GitHub" : p;
                        const target = destinations.find(
                          (t) => t.provider === primary,
                        );
                        patch({
                          provider: primary,
                          repo: target?.repo || "",
                          branch: target?.branch || "",
                          mirror:
                            p === "Both"
                              ? d.mirror ||
                                (d.provider === "GitLab"
                                  ? { repo: d.repo, branch: d.branch }
                                  : { repo: "", branch: "" })
                              : undefined,
                        });
                      }}
                    >
                      <Mark name={p} />
                      {p}
                    </button>
                  ))}
                </div>
                {destinations.map((t) => (
                  <div key={t.provider} className="destination">
                    <label>
                      {d.mirror ? t.provider + " repository" : "Repository"}
                      <button
                        className={"input " + (t.repo ? "filled" : "")}
                        onClick={() => repository(t.provider)}
                      >
                        <BookMarked />
                        <span>{t.repo || "Select repository"}</span>
                        <ChevronDown />
                      </button>
                    </label>
                    <label>
                      Branch
                      <button
                        className={"input " + (t.branch ? "filled" : "")}
                        onClick={() => branch(t)}
                      >
                        <GitBranch />
                        <span>{t.branch || "Select branch"}</span>
                        <ChevronDown />
                      </button>
                    </label>
                  </div>
                ))}
                <div>
                  <div className="flex justify-between items-center">
                    <label htmlFor="message">Commit message</label>
                    {!!d.items.length && !d.message && (
                      <button
                        className="suggest"
                        onClick={() =>
                          patch({
                            message:
                              d.items.length === 1
                                ? `Update ${d.items[0].path}`
                                : `Update ${d.items.length} files`,
                          })
                        }
                      >
                        <WandSparkles />
                        Suggest
                      </button>
                    )}
                  </div>
                  <textarea
                    id="message"
                    ref={message}
                    value={d.message}
                    onChange={(e) => patch({ message: e.target.value })}
                    placeholder="Describe your changes…"
                  />
                </div>
                <button className="primary push" onClick={prepare}>
                  <ArrowUp />
                  Review &amp; push<kbd>{mod} ↵</kbd>
                </button>
              </div>
            </section>
          </div>
          <footer>
            <button onClick={() => open("Help & privacy")}>
              <ShieldCheck />
              Private by design
            </button>
            <div className="flex gap-5">
              <button onClick={() => open("Commands")}>
                <Keyboard />
                Shortcuts
              </button>
              <button onClick={() => open("Help & privacy")}>
                <CircleHelp />
                Help
              </button>
            </div>
          </footer>
        </main>
      </div>
      {[file, folder].map((ref, i) => (
        <input
          key={i}
          hidden
          ref={ref}
          type="file"
          multiple
          {...(i ? { webkitdirectory: "" } : {})}
          onChange={(e) => {
            const incoming = Array.from(e.target.files || [], (f) => ({
              path: f.webkitRelativePath || f.name,
              file: f,
            }));
            run("Checking files", () => add(incoming));
            e.target.value = "";
          }}
        />
      ))}
      <input
        hidden
        type="file"
        accept=".json"
        ref={json}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            run("Restoring", async () => {
              const data = await restore(f);
              if (confirm("Replace your current draft with the backup?")) {
                setFilter("");
                update(data);
                choose(data.provider);
                login({});
                notify("Draft restored. Reconnect before pushing.");
              }
            });
        }}
      />
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) open();
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !busy) open();
        }}
      >
        <div className="dialogBody">
          <div className="bar">
            <h2>{modal}</h2>
            <button aria-label="Close" disabled={!!busy} onClick={() => open()}>
              <X />
            </button>
          </div>
          {modal === "Connect account" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("Connecting", async () => {
                  const clean = token.trim();
                  if (
                    !clean ||
                    /\s/.test(clean) ||
                    (provider === "GitLab"
                      ? /^(gh\w_|github_pat_)/
                      : /^glpat-/
                    ).test(clean)
                  )
                    throw Error(
                      "Check the token and provider before connecting.",
                    );
                  const api = client(provider, clean);
                  const user = await api.login();
                  login((old) => ({
                    ...old,
                    [provider]: { provider, token: clean, user },
                  }));
                  setRepos([]);
                  if (!d.mirror && provider !== d.provider)
                    patch({ provider, repo: "", branch: "" });
                  if (follow) {
                    open("Select repository");
                    setRepos(await api.repos());
                  } else open();
                  notify("Connected as " + user);
                });
              }}
            >
              <div className="switch">
                {(follow ? [provider] : hosts).map((p) => (
                  <button
                    type="button"
                    key={p}
                    className={provider === p ? "active" : ""}
                    disabled={!!busy}
                    onClick={() => {
                      choose(p);
                      secret("");
                      warn("");
                    }}
                  >
                    <Mark name={p} />
                    {p}
                  </button>
                ))}
              </div>
              <p>
                Create a personal access token on {provider} with{" "}
                {provider === "GitHub"
                  ? "Contents: Read and write for your chosen repositories."
                  : "the api scope. Use a short expiry."}
              </p>
              <a
                href={
                  provider === "GitHub"
                    ? "https://github.com/settings/personal-access-tokens/new"
                    : "https://gitlab.com/-/user_settings/personal_access_tokens"
                }
                target="_blank"
                rel="noreferrer"
              >
                Create token <ArrowUpRight />
              </a>
              <label>
                Access token
                <input
                  required
                  type="password"
                  autoComplete="off"
                  placeholder="Paste token"
                  value={token}
                  onChange={(e) => secret(e.target.value)}
                />
              </label>
              <p>
                <LockKeyhole /> Sent only to {provider}. Forgotten when you
                reload.
              </p>
              <button className="primary" disabled={!!busy}>
                Connect to {provider}
              </button>
            </form>
          )}
          {modal === "Account" && (
            <>
              {hosts.map((p) => (
                <div
                  key={p}
                  className="flex justify-between items-center gap-2"
                >
                  <span>
                    <Mark name={p} /> {p} {accounts[p]?.user}
                  </span>
                  {accounts[p] ? (
                    <button
                      className="outlineBtn"
                      onClick={() => {
                        const next = { ...accounts };
                        delete next[p];
                        login(next);
                        setRepos([]);
                        setBranches([]);
                        open();
                      }}
                    >
                      <Unplug />
                      Disconnect
                    </button>
                  ) : (
                    <button className="outlineBtn" onClick={() => connect(p)}>
                      Connect
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
          {modal === "Select repository" && (
            <>
              {searchBox}
              <div className="options">
                {repos
                  .filter((r) => match(r.name))
                  .map((r) => (
                    <button
                      key={r.name}
                      disabled={!!busy}
                      onClick={() => {
                        changeTarget(provider, r.name, r.branch);
                        open();
                      }}
                    >
                      <BookMarked />
                      {r.name}
                    </button>
                  ))}
                {!busy && !repos.some((r) => match(r.name)) && (
                  <p>
                    No repositories found. Check token access or your search.
                  </p>
                )}
              </div>
            </>
          )}
          {modal === "Select branch" && (
            <>
              {searchBox}
              <div className="options">
                {branches.filter(match).map((b) => (
                  <button
                    key={b}
                    onClick={() => {
                      changeTarget(provider, current.repo, b);
                      open();
                    }}
                  >
                    <GitBranch />
                    {b}
                  </button>
                ))}
                {!busy && !branches.some(match) && (
                  <p>
                    No branches found. Empty repositories need a first commit on{" "}
                    {provider}.
                  </p>
                )}
              </div>
            </>
          )}
          {modal === "Commands" && (
            <>
              {searchBox}
              <div className="options">
                {filtered.map(([name, git, shortcut, act], i) => (
                  <button
                    id={"cmd" + i}
                    key={name}
                    className={index === i ? "selected" : ""}
                    onMouseEnter={() => highlight(i)}
                    onClick={act}
                  >
                    {name}
                    <small>{git}</small>
                    {shortcut && <kbd>{shortcut}</kbd>}
                  </button>
                ))}
                {!filtered.length && <p>No matching commands</p>}
              </div>
            </>
          )}
          {modal === "Review push" && review && (
            <>
              <strong>{d.message}</strong>
              <p>
                {d.items.length} files · {bytes(total)}
                {d.mirror
                  ? " · Two separate commits, GitHub first. A successful commit can’t be rolled back automatically."
                  : ""}
              </p>
              {destinations.map((t, k) => (
                <div key={t.provider}>
                  <strong>
                    {t.provider} · {t.repo} / {t.branch}
                  </strong>
                  <p>
                    {
                      d.items.filter((i) => review[k].existing.has(i.path))
                        .length
                    }{" "}
                    existing files will be overwritten.
                  </p>
                  <div className="options">
                    {d.items.map((i) => (
                      <p key={i.path}>
                        {review[k].existing.has(i.path) ? "Replace" : "Add"} ·{" "}
                        {i.path}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
              <button className="primary" disabled={!!busy} onClick={push}>
                <ArrowUp />
                Confirm push
              </button>
            </>
          )}
          {["Push successful", "Push history"].includes(modal) && (
            <>
              {history.length ? (
                history
              ) : (
                <p>
                  No pushes yet. Successful pushes from this browser will appear
                  here.
                </p>
              )}
              {modal === "Push history" && logs.length > 0 && (
                <button onClick={() => log([])}>Clear history</button>
              )}
            </>
          )}
          {modal === "File details" && selected && (
            <>
              <label>
                Repository path
                <input value={path} onChange={(e) => rename(e.target.value)} />
              </label>
              <pre>{preview}</pre>
              <button
                className="primary"
                disabled={
                  !allowed(path) ||
                  d.items.some((i) => i !== selected && i.path === path)
                }
                onClick={() => {
                  patch({
                    items: d.items.map((i) =>
                      i === selected ? { ...i, path } : i,
                    ),
                  });
                  open();
                }}
              >
                Save path
              </button>
            </>
          )}
          {modal === "Clear draft" && (
            <>
              <p>
                Remove all staged files and the commit message? Your computer
                and remote repository won’t be changed.
              </p>
              <button
                className="primary"
                onClick={() => {
                  patch({ items: [], message: "" });
                  open();
                }}
              >
                Clear draft
              </button>
            </>
          )}
          {modal === "Local storage" && (
            <>
              <p>
                Drafts and push history are saved in this browser using
                IndexedDB. Storage can be cleared or evicted. Use Session →
                Export JSON for an unencrypted backup of your files and
                settings, never your token.
              </p>
              <button className="outlineBtn" onClick={exportDraft}>
                <Download />
                Export draft
              </button>
              <button
                onClick={() => {
                  if (confirm("Erase draft and history and disconnect?")) {
                    update(empty);
                    log([]);
                    login({});
                    open();
                  }
                }}
              >
                <Trash2 />
                Reset workspace
              </button>
            </>
          )}
          {modal === "Help & privacy" && (
            <>
              <strong>1. Add your files</strong>
              <p>
                Drop files or folders. Folder names are kept. Click a file to
                edit its destination path. Matching paths replace earlier
                entries.
              </p>
              <strong>2. Choose a destination</strong>
              <p>
                Connect with a token and select an initialized repository and
                branch. Write a short summary, then choose Review &amp; push to
                review before sending. Select Both to send the same changes to
                two destinations.
              </p>
              <strong>3. Check before pushing</strong>
              <p>
                No app server or analytics. Drafts stay in this browser. Only
                your selected provider receives API requests. Files are sent
                after confirmation. Provider size and rate limits apply.
              </p>
              <p>
                We skip .git, node_modules, .env files and common key files, and
                apply included .gitignore rules to incoming folders. Check for
                secrets yourself.
              </p>
              <button
                className="outlineBtn"
                onClick={() => open("Local storage")}
              >
                Storage & backups
              </button>
            </>
          )}
          {busy && (
            <p>
              <LoaderCircle className="animate-spin" /> {busy}…
            </p>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </dialog>
      {!modal && (note || busy) && (
        <div className="toast" role="status">
          {busy ? (
            <>
              <LoaderCircle className="animate-spin" />
              {busy}…
            </>
          ) : (
            note
          )}
        </div>
      )}
    </div>
  );
}
export default App;
