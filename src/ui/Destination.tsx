import {
  ArrowUp,
  ChevronDown,
  GitBranch,
  GitCommitHorizontal,
  BookMarked,
  WandSparkles,
} from "lucide-react";
import { Mark } from "./Icon";
import type { WorkspaceState } from "../state/useWorkspace";
export function Destination({ state }: { state: WorkspaceState }) {
  const {
    d,
    hosts,
    destinations,
    patch,
    repository,
    branch,
    message,
    prepare,
    mod,
  } = state;

  const mode = !d.mirror ? d.provider : d.mirror.codeberg ? 'All 3' : d.provider === 'GitLab' ? 'GitLab + Codeberg' : 'Both';
  const target = (provider: string) => {
    const found = destinations.find(t => t.provider === provider);
    return {repo: found?.repo || '', branch: found?.branch || ''};
  };
  return (
    <>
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
            {[...hosts, "Both", "All 3"].map((p) => (
              <button
                key={p}
                title={p === 'Both' ? 'GitHub + GitLab' : p === 'All 3' ? hosts.join(' + ') : p}
                aria-pressed={mode === p}
                className={mode === p ? "active" : ""}
                onClick={() => {
                  if(!state.canLeaveEditor())return;
                  const multi = p === 'Both' || p === 'All 3';
                  const provider = multi ? 'GitHub' : p;
                  patch({provider, ...target(provider), mirror: multi ? {
                    ...target('GitLab'), codeberg: p === 'All 3' ? target('Codeberg') : undefined
                  } : undefined});
                }}
              >
                <Mark name={p} />
                {p}
              </button>
            ))}
          </div>
          {mode === 'GitLab + Codeberg' && <strong>Remaining: {mode}</strong>}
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
    </>
  );
}
