/**
 * Node-safe entry: CSD parsing/validation helpers, engine option preparation,
 * the pure-JS Csound core used by checks/tests, and release metadata.
 * No DOM APIs, CSS or Vite query imports are pulled in here.
 */
import release from './player/engine/csoundRelease.json';

export { CsoundCore } from './player/engine/csound-worklet.js';
export { prepareCsd, filterAuthorOptions, forcedOptions } from './player/engine/csdOptions';
export type { PrepareCsdOptions, PreparedCsd } from './player/engine/csdOptions';
export { isCsd, getSection, stripComments, blankStrings } from './player/engine/csdText';
export { classifyLine, diagnosticsFromLog } from './player/engine/csoundLog';
export type { LogDiagnostic, LogLevel } from './player/engine/csoundLog';
export { detectMidi, MIDI_INPUT_OPCODES } from './player/engine/midiDetect';
export type { MidiDecision, MidiOverride } from './player/engine/midiDetect';
export { parseInstrument, parseReleaseDate } from './player/meta/parseInstrument';
export { parseWidgets, inputChannelDefaults, outputChannels } from './player/meta/parseWidgets';
export { extractLiteralChannelName } from './player/meta/chnChannel';
export { WIDGET_TYPES } from './player/meta/types';
export type { InstrumentMeta, MetaIssue, WidgetDef, WidgetType, WidgetParseResult, InstrumentParseResult } from './player/meta/types';

/** Pinned official Csound WASM release metadata. */
export const csoundRelease: { version: string; wasmUrl: string; bytes: number } = release;
