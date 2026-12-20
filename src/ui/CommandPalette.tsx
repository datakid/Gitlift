import { GitBranch, Search, BookMarked } from "lucide-react";

import type { WorkspaceState } from "../state/useWorkspace";
export function CommandPalette({ state }: { state: WorkspaceState }) {
  const {
    modal,
    query,
    search,
    highlight,
    filtered,
    index,
    repos,
    match,
    busy,
    error,
    changeTarget,
    provider,
    open,
    branches,
    current,
  } = state;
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

  return (
    <>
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
            {!busy && !error && !repos.some((r) => match(r.name)) && (
              <p>No repositories found. Check token access or your search.</p>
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
            {!busy && !error && !branches.length ? (
              <button
                onClick={() => {
                  changeTarget(
                    provider,
                    current.repo,
                    current.branch || "main",
                  );
                  open();
                }}
              >
                Use {current.branch || "main"} for the first commit
              </button>
            ) : (
              !busy && !error && !branches.some(match) && <p>No matching branches.</p>
            )}{" "}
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
    </>
  );
}
