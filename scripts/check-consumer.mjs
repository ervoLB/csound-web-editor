/**
 * Installs the packed npm tarball into a tiny Vite consumer app and verifies:
 *  - the emitted AudioWorklet file is rebased/served under a nested base URL,
 *  - the CodeMirror editor and opcode catalogue stay out of the eager bundle,
 *  - the player compiles/plays in a real browser with exactly one WASM request.
 *
 * Run after `npm run build:lib`:
 *   npm run check:consumer
 */
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(process.cwd());
const work = join(root, '.cache', 'consumer-check');
const pkgDir = join(work, 'app');
const nodeModulesDir = join(pkgDir, 'node_modules');

const packageJson = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const tgzName = `${packageJson.name}-${packageJson.version}.tgz`;

await rm(work, { recursive: true, force: true });
await mkdir(nodeModulesDir, { recursive: true });
await mkdir(join(pkgDir, 'src'), { recursive: true });

console.log('Packing the library…');
execFileSync('npm', ['pack', '--silent', '--pack-destination', work], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
const pkgTarget = join(nodeModulesDir, packageJson.name);
await mkdir(pkgTarget, { recursive: true });
execFileSync('tar', ['-xzf', join(work, tgzName), '-C', pkgTarget, '--strip-components=1']);

await writeFile(
  join(pkgDir, 'package.json'),
  JSON.stringify({ name: 'cswe-consumer-check', private: true, type: 'module' }, null, 2),
);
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
  `import 'csound-web-editor/style.css';
import { defineCsoundPlayer, CsoundEngine, warmUpEngine } from 'csound-web-editor';

defineCsoundPlayer();
const engine = warmUpEngine();
let peak = 0;
engine.on('level', ({ peakL, peakR }: { peakL: number; peakR: number }) => {
  peak = Math.max(peak, peakL, peakR);
});
const player = document.getElementById('p') as HTMLElement & { load: (s: unknown) => Promise<boolean>; play: () => Promise<unknown>; state: string };
const code = \`<CsoundSynthesizer>
<CsOptions>-odac</CsOptions>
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
<CsScore>\ni 1 0 z\n</CsScore>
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

const nestedBase = '/csound-portfolio/';
const viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
console.log('Building the consumer app under', nestedBase, '…');
execFileSync(
  process.execPath,
  [viteBin, 'build', '--base', nestedBase, '--outDir', 'dist', '--emptyOutDir', '--logLevel', 'warn'],
  { cwd: pkgDir, stdio: 'inherit' },
);

const dist = join(pkgDir, 'dist');
const files = await readdir(dist, { recursive: true });
const list = files.map(String);
const worklet = list.find((f) => /assets\/csound-worklet-.*\.js$/.test(f));
const editorChunk = list.find((f) => /assets\/CodeEditor-.*\.js$/.test(f));
const eagerJs = list.find((f) => /assets\/index-.*\.js$/.test(f));
if (!worklet) throw new Error(`Consumer build did not emit the worklet asset: ${list.join(', ')}`);
if (!editorChunk) throw new Error(`Consumer build did not keep the lazy CodeEditor chunk: ${list.join(', ')}`);
if (!eagerJs) throw new Error(`Consumer build did not produce an eager entry: ${list.join(', ')}`);
const eager = await readFile(join(dist, eagerJs), 'utf8');
if (eager.includes('Returns an absolute value.')) throw new Error('The opcode catalogue leaked into the eager bundle.');
if (eager.includes('csound-worklet-') && !eager.includes('new URL')) throw new Error('Unexpected worklet URL handling.');
console.log(`ok    nested-base bundle (${worklet}, ${editorChunk})`);

// Serve the built consumer under the nested base and play in Chromium.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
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
const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
try {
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
    .waitForFunction(() => window.__state() === 'playing', null, { timeout: 60_000 })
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
  await browser.close();
  server.close();
}

function expectTrue(value, message) {
  if (!value) throw new Error(`Consumer check failed: ${message}`);
}
