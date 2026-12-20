import { Layers,Mountain } from "lucide-react";
export const logo =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+CiAgPHN0eWxlPkBtZWRpYSAocHJlZmVycy1jb2xvci1zY2hlbWU6ZGFyayl7LmJne2ZpbGw6I2UyZThmMH0uZmd7c3Ryb2tlOiMwZjE3MmF9LnJvb3R7ZmlsbDojMGYxNzJhfS5ub2Rle2ZpbGw6IzA1OTY2OX19PC9zdHlsZT4KICA8cmVjdCBjbGFzcz0iYmciIHdpZHRoPSIzMiIgaGVpZ2h0PSIzMiIgcng9IjgiIGZpbGw9IiMwZjE3MmEiLz4KICA8ZyBjbGFzcz0iZmciIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2Y4ZmFmYyIgc3Ryb2tlLXdpZHRoPSIyLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+CiAgICA8cGF0aCBkPSJNMTIgMjRWOU03LjUgMTMuNSAxMiA5bDQuNSA0LjVNMTIgMjBjMC00LjUgOC41LTMgOC41LTguNSIvPgogIDwvZz4KICA8Y2lyY2xlIGNsYXNzPSJyb290IiBjeD0iMTIiIGN5PSIyNCIgcj0iMi42IiBmaWxsPSIjZjhmYWZjIi8+CiAgPGNpcmNsZSBjbGFzcz0ibm9kZSIgY3g9IjIwLjUiIGN5PSIxMSIgcj0iMi42IiBmaWxsPSIjMzRkMzk5Ii8+Cjwvc3ZnPgo=";
export function Mark({ name }: { name: string }) {
  if(name==='Codeberg')return <Mountain/>;
  if (name === "Both") return <Layers />;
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
