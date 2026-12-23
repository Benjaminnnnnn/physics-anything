/**
 * Builds site/ into one page that opens from a disk without a server.
 *   npm run dev:site     work on it, with every change shown at once
 *   npm run materials    write materials.html (scripts/materials.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

/** Each view keeps its templates in its own file. index.html names them with <!-- include views/home.html -->. */
const includes = {
  name: 'includes',
  transformIndexHtml: { order: 'pre', handler: (html) => html.replace(/<!-- include (\S+) -->/g, (_, file) => fs.readFileSync(path.join(root, file), 'utf8')) },
  handleHotUpdate({ file, server }) {
    if (file.endsWith('.html')) server.ws.send({ type: 'full-reload' });
  },
};

/** Puts the script and the styles into the page. Browsers refuse to load modules from a disk. */
const oneFile = {
  name: 'one-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html'];
    for (const [name, part] of Object.entries(bundle)) {
      if (part === page) continue;
      const code = (part.code ?? part.source).trim();
      const tag = part.code ? `<script type="module">${code.replace(/<\/(script)/gi, '<\\/$1')}</script>` : `<style>${code}</style>`;
      page.source = page.source.replace(new RegExp(`<(script|link)[^>]*${name}[^>]*>(</script>)?`), () => tag);
      delete bundle[name];
    }
  },
};

export default defineConfig({
  root,
  publicDir: false,
  server: { fs: { allow: [path.dirname(root)] } }, // the materials and the reader live in src/
  plugins: [includes, oneFile],
  build: { write: false, target: 'es2022', assetsInlineLimit: () => true, modulePreload: false, chunkSizeWarningLimit: 4000 },
});
