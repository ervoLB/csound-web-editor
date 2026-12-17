/**
 * Compiles and runs every example CSD in examples/ with the official Csound wasm,
 * the same way the browser editor does. Also validates @INSTRUMENT metadata and
 * widgets (supported types, no errors/warnings) and requires finite, non-silent
 * output, exercising MIDI notes and button widgets where needed.
 *
 *   npm run check:examples
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  CsoundCore,
  classifyLine,
  csoundRelease,
  detectMidi,
  inputChannelDefaults,
  isCsd,
  parseInstrument,
  parseWidgets,
  prepareCsd,
  WIDGET_TYPES,
} from '../src/node';

const SAMPLE_RATE = 48000;
const BLOCK = 128;
const SECONDS = 2;

async function loadWasm(root: string): Promise<WebAssembly.Module> {
  const path = join(root, '.cache', 'csound', csoundRelease.version, 'csound.wasm');
  try {
    await stat(path);
  } catch {
    console.log(`Downloading Csound ${csoundRelease.version} from ${csoundRelease.wasmUrl} …`);
    const res = await fetch(csoundRelease.wasmUrl);
    if (!res.ok) throw new Error(`Could not download Csound (HTTP ${res.status}) from ${csoundRelease.wasmUrl}`);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, new Uint8Array(await res.arrayBuffer()));
  }
  return WebAssembly.compile(await readFile(path));
}

interface Result {
  ok: boolean;
  messages: string[];
  peak: number;
  finite: boolean;
}

async function checkOne(module: WebAssembly.Module, text: string): Promise<Result> {
  const lines: string[] = [];
  const errors: string[] = [];
  const problems: string[] = [];

  if (!isCsd(text)) return { ok: false, messages: ['Not a CSD file'], peak: 0, finite: false };

  const { meta, issues: instrumentIssues } = parseInstrument(text);
  const { widgets, issues: widgetIssues } = parseWidgets(text);
  if (!meta) problems.push('No valid @INSTRUMENT metadata');
  for (const issue of [...instrumentIssues, ...widgetIssues]) problems.push(`${issue.severity}: ${issue.message}${issue.line ? ` (line ${issue.line})` : ''}`);
  for (const widget of widgets) {
    if (!(WIDGET_TYPES as readonly string[]).includes(widget.type)) problems.push(`Unsupported widget type: ${widget.type}`);
  }
  if (text.includes('@PLUGIN')) problems.push('Contains @PLUGIN; examples must use @INSTRUMENT');
  if (problems.length > 0) return { ok: false, messages: problems, peak: 0, finite: false };

  const core = new CsoundCore({
    post: (msg) => {
      if (msg.type === 'log') lines.push(...(msg.lines as string[]));
      if (msg.type === 'error') errors.push(String(msg.message));
    },
  });
  await core.init(module);
  const midi = detectMidi(text, meta?.midi).enabled;
  const channels = inputChannelDefaults(widgets);
  const prepared = prepareCsd(text, { sampleRate: SAMPLE_RATE, midi });
  let result;
  try {
    result = core.load({ csd: prepared.csd, options: prepared.options, midi, channels });
  } catch (error) {
    core.flushLog(true);
    return { ok: false, messages: [`Csound crashed while starting: ${error}`, ...lines.filter((l) => classifyLine(l) === 'error')], peak: 0, finite: false };
  }
  if (!result.ok) {
    core.flushLog(true);
    return { ok: false, messages: [result.error, ...lines.filter((l) => classifyLine(l) === 'error')], peak: 0, finite: false };
  }

  const buttonChannels = widgets.filter((w) => w.type === 'button' && w.channel_name).map((w) => w.channel_name!);
  const l = new Float32Array(BLOCK);
  const r = new Float32Array(BLOCK);
  let peak = 0;
  let finite = true;
  const blocks = Math.ceil((SECONDS * SAMPLE_RATE) / BLOCK);
  if (midi) core.midi(0x90, 60, 100);
  for (let i = 0; i < blocks && (core.playing || i === 0); i++) {
    if (i === 1 && buttonChannels.length > 0) for (const ch of buttonChannels) core.setChannel(ch, 1);
    if (i === Math.floor(blocks / 4) && buttonChannels.length > 0) for (const ch of buttonChannels) core.setChannel(ch, 0);
    if (midi && i === Math.floor(blocks / 2)) core.midi(0x80, 60, 0);
    core.render(l, r);
    for (let j = 0; j < BLOCK; j++) {
      if (!Number.isFinite(l[j]) || !Number.isFinite(r[j])) finite = false;
      peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]));
    }
  }
  core.flushLog(true);
  const errorLines = lines.filter((line) => classifyLine(line) === 'error');
  const messages = [...errors, ...errorLines];
  if (!finite) messages.push('Output contains non-finite samples');
  if (peak <= 0.0001) messages.push('Output is silent');
  return { ok: messages.length === 0 && !core.broken, messages, peak, finite };
}

const root = resolve(process.cwd());
const examplesDir = join(root, 'examples');
const files = (await readdir(examplesDir)).filter((f) => /\.csd$/i.test(f)).sort();
if (files.length === 0) {
  console.error('No .csd files found in examples/.');
  process.exit(1);
}
const module = await loadWasm(root);
let failed = 0;
for (const file of files) {
  const text = await readFile(join(examplesDir, file), 'utf8');
  const res = await checkOne(module, text);
  const db = res.peak > 0 ? `${(20 * Math.log10(res.peak)).toFixed(1)} dBFS peak` : 'silent';
  if (res.ok) {
    console.log(`ok    examples/${file} (${db})`);
  } else {
    failed++;
    console.error(`FAIL  examples/${file}`);
    for (const message of res.messages.slice(0, 12)) console.error(`      ${message}`);
  }
}
if (failed > 0) {
  console.error(`\n${failed} problem(s) found.`);
  process.exit(1);
}
console.log(`\nAll ${files.length} example(s) compile and run with Csound ${csoundRelease.version}.`);
