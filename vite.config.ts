import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'ledgerflow-offline',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        // Embed Vite's actual filenames so the browser also updates the worker on each release.
        const assets = Object.keys(bundle).filter((path) => path.startsWith('assets/')).sort();
        const html = bundle['index.html'];
        if (html?.type !== 'asset') throw new Error('Missing LedgerFlow index.html');
        const revision = createHash('sha256')
          .update(html.source)
          .update(JSON.stringify(assets))
          .digest('hex');
        const worker = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `self.ledgerFlowBuild = ${JSON.stringify({ assets, revision })};\n${worker}`,
        });
      },
    },
  ],
});
