import { ArrowUp } from "lucide-react";
import { bytes } from "../state/useWorkspace";
import type { WorkspaceState } from "../state/useWorkspace";
export function ReviewDialog({ state }: { state: WorkspaceState }) {
  const { modal, review, d, total, destinations, busy, push } = state;

  return (
    <>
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
                {!review[k].sha && " · First commit"}
              </strong>
              <p>
                {d.items.filter((i) => review[k].existing.has(i.path)).length}{" "}
                existing files will be overwritten.{" "}
                {review[k].sha &&
                  "Restore previous versions with a revert on the provider."}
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
    </>
  );
}
