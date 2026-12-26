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
  loading,
  more,
  onChange,
  onOlder,
  onClose,
}: {
  commits: Revision[];
  value: number;
  loading: boolean;
  more: boolean;
  onChange: (index: number) => void;
  onOlder: () => void;
  onClose: () => void;
}) {
  const commit = commits[value];
  const last = value >= commits.length - 1;
  return (
    <div className="rewind">
      <div className="rewindBar">
        <button type="button" className="outlineBtn" disabled={value <= 0} onClick={() => onChange(value - 1)}>
          Newer
        </button>
        <input
          type="range"
          aria-label="Rewind to an earlier commit"
          aria-valuetext={commit.title}
          min={0}
          max={commits.length - 1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <button type="button" className="outlineBtn" disabled={last && !more} onClick={() => (last ? onOlder() : onChange(value + 1))}>
          Older
        </button>
        <button type="button" onClick={onClose}>
          Back to now
        </button>
      </div>
      {value > 0 && (
        <p className="rewindNote">
          You are looking at {when(commit.date)}. Nothing changes until you bring something back.
        </p>
      )}
      <small role="status">
        {[commit.title, commit.author, commit.date && when(commit.date), loading && "Loading…"].filter(Boolean).join(" · ")}
      </small>
    </div>
  );
}
