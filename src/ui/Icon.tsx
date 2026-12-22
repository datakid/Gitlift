import { Layers,Mountain } from "lucide-react";
import { kindOf } from "../core/kind";
export function Glyph({ path, folder, big }: { path: string; folder?: boolean; big?: boolean }) {
  if (folder)
    return (
      <svg className="glyph folder" viewBox="0 0 40 40" aria-hidden="true">
        <path fill="var(--folder-back)" d="M3 10a3 3 0 0 1 3-3h9.2a3 3 0 0 1 2.2 1l2.5 2.8H34a3 3 0 0 1 3 3V30a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z" />
        <rect className="peek" x="9" y="12.5" width="22" height="16" rx="2" fill="var(--paper)" />
        <path className="flap" fill="var(--folder)" d="M3 17.5a3 3 0 0 1 3-3h28a3 3 0 0 1 3 3V31a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z" />
      </svg>
    );
  const { color, ext } = kindOf(path);
  return (
    <svg className="glyph" viewBox="0 0 40 40" aria-hidden="true">
      <path fill="var(--sheet)" stroke="var(--sheet-edge)" strokeWidth="1.2" d="M8 6a3 3 0 0 1 3-3h12.5L32 11.5V34a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3Z" />
      <path fill="var(--sheet-edge)" d="M23.5 3 32 11.5h-6a2.5 2.5 0 0 1-2.5-2.5Z" />
      {big && ext && ext.length < 6 ? (
        <>
          <rect x="4" y="20" width="25" height="11" rx="2.5" fill={color} />
          <text x="16.5" y="28.1" textAnchor="middle" fontSize="7.6" fontWeight="700" fill="#fff">{ext.toUpperCase()}</text>
        </>
      ) : (
        <rect x="13" y="22" width="14" height="8" rx="2" fill={color} />
      )}
    </svg>
  );
}
export const logo =
  "data:image/svg+xml," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#2743e3"/><g fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20V6.3M5.8 11.5 11 6.3l5.2 5.2M11 20c2.5-5 12-1.2 12-10"/><circle cx="11" cy="23.4" r="3.3"/></g><circle cx="23" cy="9.7" r="3.8" fill="#ffb52e"/></svg>');
export function Mark({ name }: { name: string }) {
  if(name==='Codeberg')return <Mountain/>;
  if (name === "Both" || name === "All 3") return <Layers />;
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
