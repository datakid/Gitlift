import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [
    {
      name: 'workspace-entry',
      transformIndexHtml: {
        order: 'pre',
        handler: html => html.replace(/<script type="importmap">[\s\S]*?src="\.\/preview\/start\.js"><\/script>/, '<script type="module" src="/src/main.tsx"></script>')
      }
    },
    react(), tailwindcss(), viteSingleFile()
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
