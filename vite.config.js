import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

/**
 * Injecte l’entrée React uniquement via Vite (dev + build).
 * index.html sur disque ne contient pas de &lt;script src="main.jsx"&gt; → pas d’erreur CORS en file://.
 */
function finaxisHtmlEntry() {
  const dynamicBlock =
    /<!--\s*finaxis:dynamic-vite-entry\s*-->[\s\S]*?<!--\s*\/finaxis:dynamic-vite-entry\s*-->/;
  const moduleMain =
    '\n  <script type="module" src="/src/main.jsx"><\/script>\n';

  return {
    name: 'finaxis-html-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (
          /<script[^>]*type\s*=\s*["']module["'][^>]*src\s*=\s*["'][^"']*main\.jsx["']/i.test(
            html
          )
        ) {
          return html;
        }
        if (dynamicBlock.test(html)) {
          return html.replace(dynamicBlock, moduleMain);
        }
        return html.replace(/<\/body>\s*<\/html>/i, moduleMain + '</body></html>');
      },
    },
  };
}

/** Copie les scripts core non bundlés (référencés dans index.html) vers dist/js/core/. */
function copyCoreScriptsToDist() {
  const files = ['app-brand.js', 'EspaceSessionBus.js', 'finaxis-api-circuit.js'];
  const srcDir = path.resolve(__dirname, 'js/core');
  return {
    name: 'copy-core-scripts',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        if (!url.startsWith('/js/core/')) return next();
        const name = path.basename(url);
        if (!files.includes(name)) return next();
        const filePath = path.join(srcDir, name);
        if (!fs.existsSync(filePath)) return next();
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist/js/core');
      fs.mkdirSync(outDir, { recursive: true });
      for (const name of files) {
        fs.copyFileSync(path.join(srcDir, name), path.join(outDir, name));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), finaxisHtmlEntry(), copyCoreScriptsToDist()],
  base: './',
  root: '.',
  publicDir: 'public',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{js,ts}'],
  },
  server: {
    host: true, // écoute sur 0.0.0.0 : accessible via IP du réseau en plus de localhost
    port: 5176,
    strictPort: true, // échoue si 5176 est déjà pris (ne bascule pas sur un autre port)
    open: true,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
      },
    },
  },
});
