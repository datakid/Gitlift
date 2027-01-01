import { ArrowUpRight } from "lucide-react";

import type { WorkspaceState } from "../state/useWorkspace";
export function HistoryDialog({ state }: { state: WorkspaceState }) {
  const { modal, logs, destinations, log, confirmAction } = state;
  const history = (
    modal === "Push successful" ? logs.slice(0, state.review?.filter(r=>r.changes.length).length||destinations.length) : logs
  ).map((l) => (
    <a
      className="history"
      key={l.url}
      href={
        /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(l.url) ? l.url : undefined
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
    <>
      {["Push successful", "Push history"].includes(modal) && (
        <>
          {modal==='Push successful'&&/^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(state.proposalUrl)&&<a href={state.proposalUrl} target="_blank" rel="noreferrer">View proposal ↗</a>}
          {state.unopened && !state.busy && (
            <button className="primary" onClick={state.openAgain}>
              Open the request into {state.unopened.branch}
            </button>
          )}
          {history.length ? (
            history
          ) : (
            <p>
              No pushes yet. Successful pushes from this browser will appear
              here.
            </p>
          )}
          {modal === "Push history" && logs.length > 0 && (
            <button
              onClick={() =>
                confirmAction(
                  "Clear history",
                  "Remove local links? This cannot be undone, but commits remain in your repository history.",
                  () => log([]),
                )
              }
            >
              Clear history
            </button>
          )}
        </>
      )}
    </>
  );
}
