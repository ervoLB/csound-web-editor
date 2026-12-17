import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * The AudioWorklet module must stay a real JS file (not a data/Blob URL) so hosts
 * with a strict CSP can load it. Vite 6's library mode inlines assets referenced via
 * `new URL(..., import.meta.url)`, so we emit the worklet file and point the built
 * chunks at it with a plain module-relative URL.
 */
function emitWorklet(): Plugin {
  return {
    name: 'emit-worklet',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'csound-worklet.js',
        source: readFileSync(resolve(__dirname, 'src/player/engine/csound-worklet.js'), 'utf8'),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'csoundRelease.json',
        source: readFileSync(resolve(__dirname, 'src/player/engine/csoundRelease.json'), 'utf8'),
      });
      // Ambient types for the plain-JS worklet module (not emitted by tsc).
      this.emitFile({
        type: 'asset',
        fileName: 'player/engine/csound-worklet.d.ts',
        source: readFileSync(resolve(__dirname, 'src/player/engine/csound-worklet.d.ts'), 'utf8'),
      });
    },
  };
}

function restoreWorkletUrl(): Plugin {
  return {
    name: 'restore-worklet-url',
    enforce: 'post',
    renderChunk(code, chunk) {
      if (!code.includes('data:text/javascript;base64,')) return null;
      const dir = chunk.fileName.includes('/') ? chunk.fileName.split('/').slice(0, -1).join('/') : '';
      const rel = dir ? relative(dir, 'csound-worklet.js') : 'csound-worklet.js';
      const relativeUrl = rel.startsWith('.') ? rel : `./${rel}`;
      const replaced = code.replace(/new URL\(\s*["']data:text\/javascript;base64,[^"']*["']\s*,\s*import\.meta\.url\s*\)/g, `new URL(${JSON.stringify(relativeUrl)}, import.meta.url)`);
      return replaced === code ? null : { code: replaced, map: null };
    },
  };
}

export default defineConfig({
  plugins: [react(), emitWorklet(), restoreWorkletUrl()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    cssTarget: ['chrome100', 'firefox100', 'safari15'],
    cssCodeSplit: false,
    sourcemap: false,
    assetsInlineLimit: 0,
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        node: resolve(__dirname, 'src/node.ts'),
        'web-component': resolve(__dirname, 'src/web-component.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      // Keep dynamic imports (the CodeMirror editor chunk) as separate files.
      output: {
        inlineDynamicImports: false,
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          const name = assetInfo.name ?? assetInfo.names?.[0] ?? '';
          if (name.endsWith('.css')) return 'style.css';
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
});
