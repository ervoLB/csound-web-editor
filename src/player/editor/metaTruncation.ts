/**
 * Visually collapses long meta-opcode comments (<@WIDGET ...>, <@INSTRUMENT ...>)
 * after their identifying field (`id` / `name`). The underlying text is untouched;
 * clicking the line (or moving the caret into the hidden part) reveals it, and
 * it collapses after 5 seconds without activity in that line.
 */
import {
  StateEffect,
  StateField,
  type ChangeDesc,
  type EditorState,
  type Extension,
  type Range,
  type Text,
} from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, WidgetType, type ViewUpdate } from '@codemirror/view';

export const META_EXPAND_MS = 5000;

interface MetaMatch {
  kind: 'WIDGET' | 'INSTRUMENT';
  /** Index of `<@KIND`. */
  start: number;
  /** Index of the opening `{` of the property object. */
  objectStart: number;
}

function findMetaMatches(line: string): MetaMatch[] {
  const matches: MetaMatch[] = [];
  const re = /<@(WIDGET|INSTRUMENT)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const objectStart = line.indexOf('{', m.index + m[0].length);
    if (objectStart === -1) continue;
    matches.push({ kind: m[1].toUpperCase() as MetaMatch['kind'], start: m.index, objectStart });
  }
  return matches;
}

/** Index of the `}` closing the property object, ignoring braces inside quotes. */
function findObjectEnd(line: string, objectStart: number): number {
  let inQuotes = false;
  for (let i = objectStart + 1; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && ch === '}') return i;
  }
  return line.length;
}

/**
 * Finds the end index of `key`'s value inside a `key: value; key: value` object,
 * splitting only on separators outside quotes (matching the metadata parser).
 */
function findPropertyValueEnd(line: string, objectStart: number, objectEnd: number, key: string): number | null {
  let segmentStart = objectStart + 1;
  let inQuotes = false;

  const checkSegment = (end: number): number | null => {
    const raw = line.slice(segmentStart, end);
    const colon = raw.indexOf(':');
    if (colon === -1) return null;
    const propKey = raw.slice(0, colon).trim();
    if (propKey !== key) return null;
    // Find the trimmed end of the value in the original line.
    let valueEnd = end;
    while (valueEnd > segmentStart + colon + 1 && /\s/.test(line[valueEnd - 1])) valueEnd--;
    let valueStart = segmentStart + colon + 1;
    while (valueStart < valueEnd && /\s/.test(line[valueStart])) valueStart++;
    if (valueStart >= valueEnd) return null;
    return valueEnd;
  };

  for (let i = objectStart + 1; i < objectEnd; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === ';' || ch === ',')) {
      const found = checkSegment(i);
      if (found !== null) return found;
      segmentStart = i + 1;
    }
  }
  return checkSegment(objectEnd);
}

/**
 * Returns the line-relative index right after the identifying value (the id of a
 * @WIDGET or the name of an @INSTRUMENT). Everything from there to the end of
 * the line is hidden while collapsed. Returns null when there is nothing to hide.
 */
export function findMetaTruncation(lineText: string): number | null {
  for (const meta of findMetaMatches(lineText)) {
    const objectEnd = findObjectEnd(lineText, meta.objectStart);
    const key = meta.kind === 'WIDGET' ? 'id' : 'name';
    const cut = findPropertyValueEnd(lineText, meta.objectStart, objectEnd, key);
    if (cut !== null && cut < lineText.length) return cut;
  }
  return null;
}

const expandMetaLine = StateEffect.define<number>();
const collapseMetaLine = StateEffect.define<number>();

interface MetaTruncationState {
  expanded: Set<number>;
}

/** Map an expanded line through a change; null if its whole line was deleted/replaced. */
export function mapLineThroughChanges(oldDoc: Text, changes: ChangeDesc, newDoc: Text, lineNo: number): number | null {
  if (lineNo < 1 || lineNo > oldDoc.lines) return null;
  const oldLine = oldDoc.line(lineNo);
  let removed = false;
  changes.iterChangedRanges((fromA, toA) => {
    if (fromA <= oldLine.from && toA >= oldLine.to && toA > fromA) removed = true;
  });
  if (removed) return null;
  const pos = changes.mapPos(oldLine.from, 1);
  if (pos > newDoc.length) return null;
  return newDoc.lineAt(pos).number;
}

/** Line whose hidden suffix contains the main selection head, if any. */
function hiddenCaretLine(state: EditorState): number | null {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  const cut = findMetaTruncation(line.text);
  if (cut === null) return null;
  const hiddenFrom = line.from + cut;
  return head > hiddenFrom && head <= line.to ? line.number : null;
}

const metaState = StateField.define<MetaTruncationState>({
  create: () => ({ expanded: new Set<number>() }),
  update(value, tr) {
    let expanded = value.expanded;
    let changed = false;
    if (tr.docChanged) {
      const mapped = new Set<number>();
      for (const lineNo of expanded) {
        const next = mapLineThroughChanges(tr.startState.doc, tr.changes, tr.state.doc, lineNo);
        if (next !== null) mapped.add(next);
      }
      expanded = mapped;
      changed = true;
    }
    for (const effect of tr.effects) {
      if (effect.is(expandMetaLine)) {
        const lineNo = effect.value;
        if (!expanded.has(lineNo) && lineNo >= 1 && lineNo <= tr.state.doc.lines) {
          if (expanded === value.expanded) expanded = new Set(expanded);
          expanded.add(lineNo);
          changed = true;
        }
      } else if (effect.is(collapseMetaLine)) {
        if (expanded.has(effect.value)) {
          if (expanded === value.expanded) expanded = new Set(expanded);
          expanded.delete(effect.value);
          changed = true;
        }
      }
    }
    // Moving the caret into hidden text expands that line so typing can never
    // land in invisible text (keyboard/search navigation included). Only the
    // caret's line expands, not every meta line crossed by a large selection.
    const caretLine = hiddenCaretLine(tr.state);
    if (caretLine !== null && !expanded.has(caretLine)) {
      if (expanded === value.expanded) expanded = new Set(expanded);
      expanded.add(caretLine);
      changed = true;
    }
    return changed ? { expanded } : value;
  },
  provide(field) {
    return EditorView.decorations.compute([field], (state) => buildDecorations(state, state.field(field).expanded));
  },
});

class MetaEllipsisWidget extends WidgetType {
  eq(other: MetaEllipsisWidget): boolean {
    return other instanceof MetaEllipsisWidget;
  }
  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'cm-meta-ellipsis';
    span.textContent = '…';
    span.title = 'Click to expand';
    return span;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

const ellipsis = new MetaEllipsisWidget();

function buildDecorations(state: EditorState, expanded: Set<number>): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (let lineNo = 1; lineNo <= state.doc.lines; lineNo++) {
    if (expanded.has(lineNo)) continue;
    const line = state.doc.line(lineNo);
    if (!line.text.includes('@')) continue;
    const cut = findMetaTruncation(line.text);
    if (cut === null) continue;
    ranges.push(Decoration.replace({ widget: ellipsis, side: 1, inclusive: false }).range(line.from + cut, line.to));
  }
  return Decoration.set(ranges, true);
}

function lineForEvent(view: EditorView, event: MouseEvent): number | null {
  // Only clicks on an actual line expand it (not the gutter or empty space below).
  const target = event.target as HTMLElement | null;
  const lineEl = target?.closest?.('.cm-line');
  if (!lineEl || !view.contentDOM.contains(lineEl)) return null;
  const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (pos === null) return null;
  const line = view.state.doc.lineAt(pos);
  return findMetaTruncation(line.text) === null ? null : line.number;
}

interface TimerEntry {
  handle: ReturnType<typeof setTimeout>;
  line: number;
}

const metaPlugin = ViewPlugin.fromClass(
  class {
    private timers = new Map<number, TimerEntry>();

    constructor(private readonly view: EditorView) {}

    private schedule(lineNo: number) {
      const existing = this.timers.get(lineNo);
      if (existing) clearTimeout(existing.handle);
      const entry = { line: lineNo } as TimerEntry;
      entry.handle = setTimeout(() => {
        this.dropEntry(entry);
        const state = this.view.state;
        const lineNow = entry.line;
        if (!state.field(metaState).expanded.has(lineNow) || lineNow > state.doc.lines) return;
        const line = state.doc.line(lineNow);
        const cut = findMetaTruncation(line.text);
        if (cut !== null) {
          const hiddenFrom = line.from + cut;
          const head = state.selection.main.head;
          if (head > hiddenFrom && head <= line.to && state.doc.lineAt(head).number === lineNow) {
            // Never collapse under a caret in the hidden suffix.
            this.view.dispatch({ effects: expandMetaLine.of(lineNow) });
            return;
          }
        }
        this.view.dispatch({ effects: collapseMetaLine.of(lineNow) });
      }, META_EXPAND_MS);
      this.timers.set(lineNo, entry);
    }

    private dropEntry(entry: TimerEntry) {
      for (const [key, value] of this.timers) {
        if (value === entry) {
          this.timers.delete(key);
          break;
        }
      }
    }

    update(update: ViewUpdate) {
      const expanded = update.state.field(metaState).expanded;

      // Drop timers for lines no longer expanded, then map the remaining timers
      // through document changes (dropping ones whose line was deleted/replaced).
      const nextTimers = new Map<number, TimerEntry>();
      for (const [oldLine, entry] of this.timers) {
        const newLine = update.docChanged
          ? mapLineThroughChanges(update.startState.doc, update.changes, update.state.doc, oldLine)
          : oldLine;
        if (newLine === null || !expanded.has(newLine) || nextTimers.has(newLine)) {
          clearTimeout(entry.handle);
          continue;
        }
        entry.line = newLine;
        nextTimers.set(newLine, entry);
      }
      this.timers = nextTimers;

      const touched = new Set<number>();
      if (update.docChanged) {
        update.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
          const from = Math.min(fromB, update.state.doc.length);
          const to = Math.min(Math.max(toB, fromB), update.state.doc.length);
          const first = update.state.doc.lineAt(from).number;
          const last = update.state.doc.lineAt(to).number;
          for (let n = first; n <= last; n++) touched.add(n);
        });
      }

      for (const tr of update.transactions) {
        for (const effect of tr.effects) {
          if (effect.is(expandMetaLine)) touched.add(effect.value);
        }
      }

      if (update.selectionSet) {
        for (const lineNo of expanded) {
          if (lineNo > update.state.doc.lines) continue;
          const line = update.state.doc.line(lineNo);
          if (update.state.selection.ranges.some((r) => r.from <= line.to && r.to >= line.from)) touched.add(lineNo);
        }
      }

      // Lines that became expanded without an explicit effect (selection moved
      // into hidden text) need a timer too.
      const oldExpanded = update.startState.field(metaState, false)?.expanded;
      if (!oldExpanded) {
        for (const lineNo of expanded) touched.add(lineNo);
      } else {
        for (const lineNo of expanded) if (!oldExpanded.has(lineNo)) touched.add(lineNo);
      }

      for (const lineNo of touched) {
        if (expanded.has(lineNo)) this.schedule(lineNo);
      }
      for (const lineNo of expanded) {
        if (!this.timers.has(lineNo)) this.schedule(lineNo);
      }
    }

    destroy() {
      for (const entry of this.timers.values()) clearTimeout(entry.handle);
      this.timers.clear();
    }
  },
  {
    eventHandlers: {
      mousedown(event, view) {
        const lineNo = lineForEvent(view, event);
        if (lineNo !== null) view.dispatch({ effects: expandMetaLine.of(lineNo) });
        return false;
      },
    },
  },
);

/** CodeMirror extension that collapses long @WIDGET / @INSTRUMENT comments. */
export function metaTruncation(): Extension {
  return [metaState, metaPlugin];
}
