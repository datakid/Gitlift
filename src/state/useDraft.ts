import { useState, useEffect, useReducer, useRef } from "react";
import { get, set } from "idb-keyval";
import { validateDraft, empty, type Draft, type Item } from "../core/draft";
export type Log = { url: string; title: string; target: string; date: string };
export type Trail = { steps: { label: string; items: Item[]; time: number }[]; at: number };
const key = "gitlift-v1";
const depth = 80;
type Edit = Draft | ((old: Draft) => Draft);
export function useDraft(choose: (p: string) => void) {
  const [d, update] = useReducer(
    (draft: Draft, edit: Edit) =>
      typeof edit === "function" ? edit(draft) : edit,
    empty,
  );
  const [ready, init] = useState(false),
    [saved, save] = useState("Loading"),
    [logs, log] = useState<Log[]>([]),
    [writable, enable] = useState(false);
  useEffect(() => {
    let active = true;
    get<{ d: unknown; logs: Log[] }>(key)
      .then((data) => {
        if (!active) return;
        if (data !== undefined) {
          const draft = validateDraft(data.d);
          const history = data.logs ?? [];
          if (
            !Array.isArray(history) ||
            !history.every(
              (l) =>
                l &&
                [l.url, l.title, l.target, l.date].every(
                  (s) => typeof s === "string",
                ),
            )
          )
            throw Error("Invalid history");
          update(draft);
          choose(draft.provider);
          log(history);
        }
        enable(true);
      })
      .catch(() => active && save("Storage unavailable"))
      .finally(() => active && init(true));
    return () => {
      active = false;
    };
  }, [choose]);
  const stored = useRef<Item[] | undefined>(undefined);
  useEffect(() => {
    if (!ready || !writable) return;
    let active = true;
    save("Saving…");
    let pending = true;
    const flush = () => {
      if (!pending) return;
      pending = false;
      set(key, { d, logs })
        .then(() => {
          stored.current = d.items;
          if (active) save("Saved locally");
        })
        .catch(() => active && save("Not saved"));
    };
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    // Every save rewrites all staged files, so wait for a longer pause while only text changes.
    const typing = d.items.length > 0 && stored.current === d.items;
    const timer = setTimeout(flush, typing ? 1000 : Math.min(1500, 180 + d.items.length / 4));
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", flush);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", flush);
    };
  }, [ready, writable, d, logs]);
  const [trail, record] = useState<Trail>({ steps: [], at: 0 });
  const forget = () => record({ steps: [], at: 0 });
  const patch = (p: Partial<Draft>) => {
    if (p.items) forget();
    update((old) => ({ ...old, ...p }));
  };
  const change = (items: Item[], label: string) => {
    const time = Date.now();
    const start = d.items;
    record(({ steps, at }) => {
      const past = steps.length
        ? steps.slice(0, at + 1)
        : [{ label: "Starting point", items: start, time }];
      const next = [...past, { label, items, time }].slice(-depth - 1);
      return { steps: next, at: next.length - 1 };
    });
    update((old) => ({ ...old, items }));
  };
  const jump = (to: number) => {
    const step = trail.steps[to];
    if (!step || to === trail.at) return false;
    update((old) => ({ ...old, items: step.items }));
    record({ ...trail, at: to });
    return true;
  };
  return { d, update, patch, change, jump, trail, forget, logs, log, saved, ready };
}
