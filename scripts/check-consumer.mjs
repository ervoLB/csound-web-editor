/**
 * Packs the library, installs the tarball into an isolated consumer app (outside
 * this repo so node_modules cannot leak in), typechecks its public entries
 * strictly, builds under a nested base URL and verifies in Chromium:
 *  - the emitted AudioWorklet file is rebased/served correctly,
 *  - CodeMirror/opcode catalogue stay in the lazy editor chunk,
 *  - the player compiles/plays with exactly one WASM request.
 *
 * Run after `npm run build:lib`:
 *   npm run check:consumer
 */
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(process.cwd());
const work = await mkdtemp(join(tmpdir(), 'cswe-consumer-'));
const nestedBase = '/csound-portfolio/';
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

let browser;
let server;

try {
  const pkgDir = join(work, 'app');
  await mkdir(join(pkgDir, 'src'), { recursive: true });
  const packageJson = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const tgzName = `${packageJson.name}-${packageJson.version}.tgz`;

  console.log('Packing the library and installing it into an isolated consumer…');
  execFileSync('npm', ['pack', '--silent', '--pack-destination', work], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  await writeFile(
    join(pkgDir, 'package.json'),
    JSON.stringify(
      {
        name: 'cswe-consumer-check',
        private: true,
        type: 'module',
        dependencies: { [packageJson.name]: `file:${join(work, tgzName)}` },
      },
      null,
      2,
    ),
  );
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--prefer-offline'], {
    cwd: pkgDir,
    stdio: ['ignore', 'ignore', 'inherit'],
  });

  await writeFile(
    join(pkgDir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        include: ['src/typecheck.ts'],
      },
      null,
      2,
    ),
  );
  await writeFile(
    join(pkgDir, 'src', 'typecheck.ts'),
    `import type { PlayerHandle, PlayerShellProps } from '${packageJson.name}';
import { CsoundCore, csoundRelease, parseInstrument } from '${packageJson.name}/node';
import { defineCsoundWebEditor } from '${packageJson.name}/web-component';

export const version: string = csoundRelease.version;
export const parse = parseInstrument;
export const core = CsoundCore;
export const define = defineCsoundWebEditor;
export type Handle = PlayerHandle;
export type Props = PlayerShellProps;
`,
  );
  execFileSync(process.execPath, [tscBin, '-p', join(pkgDir, 'tsconfig.json')], { cwd: pkgDir, stdio: 'inherit' });
  console.log('ok    strict typecheck of package entries');

  await writeFile(
    join(pkgDir, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8"><title>consumer</title></head><body>
<button id="play">Play</button>
<csound-player id="p"></csound-player>
<script type="module" src="/src/main.ts"></script>
</body></html>`,
  );
  await writeFile(
    join(pkgDir, 'src', 'main.ts'),
    `import '${packageJson.name}/style.css';
import { defineCsoundPlayer, CsoundEngine, warmUpEngine } from '${packageJson.name}';

defineCsoundPlayer();
const engine = warmUpEngine();
let peak = 0;
engine.on('level', ({ peakL, peakR }: { peakL: number; peakR: number }) => {
  peak = Math.max(peak, peakL, peakR);
});
const player = document.getElementById('p') as HTMLElement & { load: (s: unknown) => Promise<boolean>; play: () => Promise<unknown>; state: string };
const code = \`<CsoundSynthesizer>
<CsOptions>
-odac
</CsOptions>
<CsInstruments>
sr = 48000
ksmps = 64
nchnls = 2
0dbfs = 1
instr 1
  a1 = poscil(0.3, 440)
  outs a1, a1
endin
</CsInstruments>
<CsScore>
i 1 0 z
</CsScore>
</CsoundSynthesizer>\`;
document.getElementById('play')?.addEventListener('click', () => {
  void player.play();
});
Object.assign(window, {
  __loaded: player.load({ code, title: 'Consumer test' }),
  __state: () => player.state,
  __peak: () => peak,
});
`,
  );

  console.log('Building the consumer app under', nestedBase, '…');
  execFileSync(
    process.execPath,
    [viteBin, 'build', '--base', nestedBase, '--outDir', 'dist', '--emptyOutDir', '--logLevel', 'warn'],
    { cwd: pkgDir, stdio: 'inherit' },
  );

  const dist = join(pkgDir, 'dist');
  const files = (await readdir(dist, { recursive: true })).map(String);
  const worklet = files.find((f) => /assets\/csound-worklet-.*\.js$/.test(f));
  const editorChunks = files.filter((f) => /assets\/CodeEditor-.*\.js$/.test(f));
  const eagerFiles = files.filter((f) => /assets\/.*\.js$/.test(f) && !editorChunks.includes(f) && f !== worklet);
  if (!worklet) throw new Error(`Consumer build did not emit the worklet asset: ${files.join(', ')}`);
  if (editorChunks.length === 0) throw new Error(`Consumer build did not keep the lazy CodeEditor chunk: ${files.join(', ')}`);
  if (eagerFiles.length === 0) throw new Error(`Consumer build did not produce an eager bundle: ${files.join(', ')}`);
  const sentinel = 'Returns an absolute value.';
  const editorText = (await Promise.all(editorChunks.map((f) => readFile(join(dist, f), 'utf8')))).join('\n');
  if (!editorText.includes(sentinel)) throw new Error('The lazy editor chunk does not contain the opcode catalogue (check is not meaningful).');
  for (const file of eagerFiles) {
    const text = await readFile(join(dist, file), 'utf8');
    if (text.includes(sentinel)) throw new Error(`The opcode catalogue leaked into the eager bundle: ${file}`);
  }
  console.log(`ok    nested-base bundle (${worklet}, ${editorChunks.join(', ')}); catalogue only in lazy chunk`);

  // Serve the built consumer under the nested base and play in Chromium.
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (!url.pathname.startsWith(nestedBase)) {
        res.writeHead(404).end('not found');
        return;
      }
      let rel = url.pathname.slice(nestedBase.length) || 'index.html';
      if (rel.endsWith('/')) rel += 'index.html';
      const file = join(dist, rel);
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const port = server.address().port;
  browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  const page = await browser.newPage();
  const wasmRequests = [];
  const errors = [];
  page.on('request', (req) => {
    if (req.url().endsWith('.wasm')) wasmRequests.push(req.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`http://127.0.0.1:${port}${nestedBase}`);
  await page.waitForFunction(() => window.__loaded !== undefined);
  expectTrue(await page.evaluate(() => window.__loaded), 'player.load resolved');
  await page.click('#play');
  const reachedPlaying = await page
    .waitForFunction(() => window.__state() === 'playing', null, { timeout: 90_000 })
    .then(() => true)
    .catch(() => false);
  const stateAfter = await page.evaluate(() => window.__state());
  if (!reachedPlaying || stateAfter !== 'playing') {
    throw new Error(`Consumer playback failed: state=${stateAfter}; wasm requests=${wasmRequests.length}; errors=${errors.join('; ')}`);
  }
  await page.waitForFunction(() => window.__peak() > 0.05, null, { timeout: 20_000 });
  expectTrue(wasmRequests.length === 1, `one WASM request (got ${wasmRequests.length})`);
  expectTrue(wasmRequests[0].includes('unpkg.com/@csound/wasm-bin'), 'WASM comes from the pinned unpkg URL');
  expectTrue(errors.length === 0, `no browser errors (got ${errors.join('; ')})`);
  console.log('ok    consumer playback in Chromium, one WASM request');
} finally {
  await browser?.close();
  server?.close();
  await rm(work, { recursive: true, force: true });
}

function expectTrue(value, message) {
  if (!value) throw new Error(`Consumer check failed: ${message}`);
}
