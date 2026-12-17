/** Valid starter CSD for File → New. */
export const STARTER_CSD = `<CsoundSynthesizer>
<CsOptions>
-odac
</CsOptions>
<CsInstruments>
sr = 48000
ksmps = 64
nchnls = 2
0dbfs = 1

instr 1
    k_freq = chnget("freq") ; <@WIDGET knob:{id: "knob_freq"; label: "Frequency [Hz]"; channel: "freq"; range: 100-1000; default: 440; scale: "logarithmic"}>
    k_amp = chnget("amp") ; <@WIDGET slider:{id: "slider_amp"; label: "Amplitude"; channel: "amp"; range: 0-1; default: 0.4}>
    a_out = oscili(k_amp, k_freq)
    outs(a_out, a_out)
endin
</CsInstruments>
<CsScore>
i 1 0 z
</CsScore>
</CsoundSynthesizer>
`;

export const STARTER_NAME = 'Untitled';
