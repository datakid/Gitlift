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
  const foundRepos = repos.filter((r) => match(r.name));
  const foundBranches = branches.filter(match);
  const useRepo = (r: (typeof repos)[number]) => {
    changeTarget(provider, r.name, r.branch);
    open();
  };
  const useBranch = (name: string) => {
    changeTarget(provider, current.repo, name);
    open();
  };
  const choices =
    modal === "Select repository"
      ? foundRepos.map((r) => () => useRepo(r))
      : modal === "Select branch"
        ? foundBranches.map((b) => () => useBranch(b))
        : filtered.map((c) => c[3]);
  const option = (i: number) => ({
    id: "cmd" + i,
    className: index === i ? "selected" : "",
    onMouseEnter: () => highlight(i),
  });
  const searchBox = (
    <label className="search">
      <Search />
      <input
        autoFocus
        aria-label={modal}
        placeholder={modal === "Find anything" ? "Type a file name or an action…" : "Search…"}
        value={query}
        onChange={(e) => {
          search(e.target.value);
          highlight(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            if (!busy) choices[index]?.();
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const next = Math.max(
              0,
              Math.min(
                choices.length - 1,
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
            {foundRepos.map((r, i) => (
              <button
                {...option(i)}
                key={r.name}
                disabled={!!busy}
                onClick={() => useRepo(r)}
              >
                <BookMarked />
                {r.name}
              </button>
            ))}
            {!busy && error && !repos.length && (
              <button onClick={() => state.repository(provider)}>Try again</button>
            )}
            {!busy && !error && !foundRepos.length && (
              <p>No repositories found. Check token access or your search.</p>
            )}
          </div>
        </>
      )}
      {modal === "Select branch" && (
        <>
          {searchBox}
          <div className="options">
            {foundBranches.map((b, i) => (
              <button {...option(i)} key={b} onClick={() => useBranch(b)}>
                <GitBranch />
                {b}
              </button>
            ))}
            {!busy && error && !branches.length && (
              <button onClick={() => state.branch(current)}>Try again</button>
            )}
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
              !busy && !error && !foundBranches.length && <p>No matching branches.</p>
            )}{" "}
          </div>
        </>
      )}
      {modal === "Find anything" && (
        <>
          {searchBox}
          <div className="options">
            {filtered.map(([name, git, shortcut, act], i) => (
              <button
                {...option(i)}
                key={git + name}
                onClick={act}
              >
                {name}
                <small>{git}</small>
                {shortcut && <kbd>{shortcut}</kbd>}
              </button>
            ))}
            {!filtered.length && <p>No matching files or actions</p>}
          </div>
        </>
      )}
    </>
  );
}
