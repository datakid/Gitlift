import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
export default defineConfig({
  base:'./',
  plugins:[react(),tailwindcss(),{
    name:'application-entry',
    transformIndexHtml:{order:'pre',handler(html){return html.replace('./source.js','/src/main.tsx');}}
  },{
    name:'dev-csp',
    apply:'serve',
    transformIndexHtml(html){return html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");}
  }]
});
