import algoSynth from '../../examples/algo_synth.csd?raw';
import basicSynth from '../../examples/basic_synth.csd?raw';
import buttonStates from '../../examples/button_states.csd?raw';
import dropdownModulations from '../../examples/dropdown_modulations.csd?raw';
import expressiveSynth from '../../examples/expressive_synth.csd?raw';
import knobsAndSliders from '../../examples/knobs_and_sliders.csd?raw';
import levelMeter from '../../examples/level_meter.csd?raw';
import subSynth from '../../examples/sub_synth.csd?raw';
import vibratoSynth from '../../examples/vibrato_synth.csd?raw';
import xyPadModulation from '../../examples/xy_pad_modulation.csd?raw';
import { parseInstrument } from '../player/meta/parseInstrument';

export interface Example {
  id: string;
  title: string;
  description: string;
  tags: string[];
  code: string;
}

const RAW: Array<{ id: string; code: string }> = [
  { id: 'basic_synth', code: basicSynth },
  { id: 'vibrato_synth', code: vibratoSynth },
  { id: 'knobs_and_sliders', code: knobsAndSliders },
  { id: 'algo_synth', code: algoSynth },
  { id: 'dropdown_modulations', code: dropdownModulations },
  { id: 'xy_pad_modulation', code: xyPadModulation },
  { id: 'sub_synth', code: subSynth },
  { id: 'expressive_synth', code: expressiveSynth },
  { id: 'level_meter', code: levelMeter },
  { id: 'button_states', code: buttonStates },
];

export const EXAMPLES: Example[] = RAW.map(({ id, code }) => {
  const meta = parseInstrument(code).meta;
  return {
    id,
    title: meta?.name ?? id.replace(/_/g, ' '),
    description: meta?.description ?? '',
    tags: meta?.tags ?? [],
    code,
  };
});

export function findExample(id: string): Example | undefined {
  return EXAMPLES.find((e) => e.id === id);
}
