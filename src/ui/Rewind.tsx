import type { Revision } from "../providers/types";

const when = (date: string) =>
  new Date(date).toLocaleString(undefined, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

export function Rewind({
  commits,
  value,
  loaded,
  onChange,
  onClose,
}: {
  commits: Revision[];
  value: number;
  loaded?: string;
  onChange: (index: number) => void;
  onClose: () => void;
}) {
  if (!commits.length) return null;
  const commit = commits[value];
  return (
    <div className="rewind">
      <div className="rewindBar">
        <strong>Rewind</strong>
        <button
          type="button"
          className="outlineBtn"
          disabled={value <= 0}
          onClick={() => onChange(value - 1)}
        >
          Newer
        </button>
        <input
          type="range"
          aria-label="Rewind to an earlier commit"
          min={0}
          max={commits.length - 1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <button
          type="button"
          className="outlineBtn"
          disabled={value >= commits.length - 1}
          onClick={() => onChange(value + 1)}
        >
          Older
        </button>
        <button type="button" onClick={onClose}>
          Back to now
        </button>
      </div>
      <p className="rewindNote">
        {value === 0
          ? "You are looking at the latest commit."
          : `You are looking at ${when(commit.date)}. Nothing changes until you bring something back.`}
      </p>
      {value > 0 && (
        <small>
          {commit.title} · {commit.author} · {loaded ? `commit ${loaded}` : "Loading…"}
        </small>
      )}
    </div>
  );
}
