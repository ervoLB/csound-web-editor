import { describe, expect, it } from 'vitest';
import { ChangeSet, Text } from '@codemirror/state';
import { findMetaTruncation, mapLineThroughChanges } from '../../src/player/editor/metaTruncation';

describe('findMetaTruncation', () => {
  it('truncates @WIDGET comments right after the id value', () => {
    const line = 'k_freq = chnget("freq") ; <@WIDGET knob:{id: "knob_freq"; label: "Frequency"; range: 100-1000}>';
    const cut = findMetaTruncation(line);
    expect(cut).not.toBeNull();
    expect(line.slice(0, cut!)).toBe('k_freq = chnget("freq") ; <@WIDGET knob:{id: "knob_freq"');
    expect(line.slice(cut!)).toContain('range:');
  });

  it('truncates @INSTRUMENT comments right after the name value', () => {
    const line = ';<@INSTRUMENT: {name: "Basic Synth"; description: "A synth"; tags: "basics"}>';
    const cut = findMetaTruncation(line);
    expect(line.slice(0, cut!)).toBe(';<@INSTRUMENT: {name: "Basic Synth"');
  });

  it('supports single-quoted and unquoted values', () => {
    const single = '<@WIDGET slider:{id: \'my_slider\'; label: "x"}>';
    expect(single.slice(0, findMetaTruncation(single)!)).toBe("<@WIDGET slider:{id: 'my_slider'");
    const bare = '<@WIDGET knob:{id: knob_1; label: "x"}>';
    expect(bare.slice(0, findMetaTruncation(bare)!)).toBe('<@WIDGET knob:{id: knob_1');
  });

  it('handles bare names with spaces and ignores field-like text inside earlier values', () => {
    const bareName = ';<@INSTRUMENT: {name: Basic Synth; description: "x"}>';
    expect(bareName.slice(0, findMetaTruncation(bareName)!)).toBe(';<@INSTRUMENT: {name: Basic Synth');
    const quotedLabel = '<@WIDGET knob:{label: "Osc id: foo"; id: "k1"; range: 0-1}>';
    expect(quotedLabel.slice(0, findMetaTruncation(quotedLabel)!)).toBe('<@WIDGET knob:{label: "Osc id: foo"; id: "k1"');
    const noId = '<@WIDGET knob:{label: "id: 5"; range: 0-1}>';
    expect(findMetaTruncation(noId)).toBeNull();
    const apostrophe = "<@WIDGET knob:{label: Bob's Knob; id: \"k1\"; range: 0-1}>";
    expect(apostrophe.slice(0, findMetaTruncation(apostrophe)!)).toBe('<@WIDGET knob:{label: Bob\'s Knob; id: "k1"');
  });

  it('returns null when there is nothing to hide or no meta comment', () => {
    expect(findMetaTruncation('instr 1')).toBeNull();
    expect(findMetaTruncation(';<@WIDGET knob:{id: "only_id"')).toBeNull();
    expect(findMetaTruncation(';<@WIDGET knob:{label: "no id"}>')).toBeNull();
    expect(findMetaTruncation(';<@INSTRUMENT: {description: "no name"}>')).toBeNull();
  });
});

describe('mapLineThroughChanges', () => {
  const doc = Text.of(['line 1', 'line 2', 'line 3', 'line 4']);

  it('follows a line when lines are inserted or deleted above it', () => {
    const insert = ChangeSet.of({ from: doc.line(1).from, insert: 'new line\n' }, doc.length);
    const afterInsert = insert.apply(doc);
    expect(mapLineThroughChanges(doc, insert, afterInsert, 3)).toBe(4);

    const removeAbove = ChangeSet.of({ from: doc.line(1).from, to: doc.line(2).from, insert: '' }, doc.length);
    const afterRemove = removeAbove.apply(doc);
    expect(mapLineThroughChanges(doc, removeAbove, afterRemove, 3)).toBe(2);
  });

  it('drops a line that is deleted or replaced as a whole', () => {
    const removeLine = ChangeSet.of({ from: doc.line(2).from, to: doc.line(3).from, insert: '' }, doc.length);
    expect(mapLineThroughChanges(doc, removeLine, removeLine.apply(doc), 2)).toBeNull();

    const replaceAll = ChangeSet.of({ from: 0, to: doc.length, insert: 'other' }, doc.length);
    expect(mapLineThroughChanges(doc, replaceAll, replaceAll.apply(doc), 3)).toBeNull();
  });

  it('keeps a line when editing inside it', () => {
    const edit = ChangeSet.of({ from: doc.line(3).from + 1, to: doc.line(3).from + 2, insert: 'X' }, doc.length);
    expect(mapLineThroughChanges(doc, edit, edit.apply(doc), 3)).toBe(3);
  });
});
