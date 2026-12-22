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
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+CiAgPHN0eWxlPkBtZWRpYShwcmVmZXJzLWNvbG9yLXNjaGVtZTpkYXJrKXsuYmd7ZmlsbDojZTJlOGYwfS5saW5le3N0cm9rZTojMGYxNzJhfS50aXB7ZmlsbDojMDU5NjY5fX08L3N0eWxlPgogIDxyZWN0IGNsYXNzPSJiZyIgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iOCIgZmlsbD0iIzBmMTcyYSIvPgogIDxnIGNsYXNzPSJsaW5lIiBmaWxsPSJub25lIiBzdHJva2U9IiNmOGZhZmMiIHN0cm9rZS13aWR0aD0iMy4yIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiPgogICAgPHBhdGggZD0iTTExIDIwVjYuM001LjggMTEuNSAxMSA2LjNsNS4yIDUuMk0xMSAyMGMyLjUtNSAxMi0xLjIgMTItMTAiLz4KICAgIDxjaXJjbGUgY3g9IjExIiBjeT0iMjMuNCIgcj0iMy4zIi8+CiAgPC9nPgogIDxjaXJjbGUgY2xhc3M9InRpcCIgY3g9IjIzIiBjeT0iOS43IiByPSIzLjgiIGZpbGw9IiMzNGQzOTkiLz4KPC9zdmc+Cg==";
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
