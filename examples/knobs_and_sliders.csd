<CsoundSynthesizer>
<CsOptions>
-odac
</CsOptions>
<CsInstruments>
;<@INSTRUMENT: {name: "Knobs and Sliders"; description: "A seven-parameter synth with a resonant filter, LFO and reverb."; tags: "knobs, sliders, synth, effects"}>

sr = 48000
ksmps = 64
nchnls = 2
0dbfs = 1

instr 1
    k_freq = chnget("freq") ; <@WIDGET knob:{id: "knob_freq"; label: "Frequency [Hz]"; channel: "freq"; range: 40-1000; default: 110; scale: "logarithmic"}>
    k_cutoff = chnget("cutoff") ; <@WIDGET knob:{id: "knob_cutoff"; label: "Filter Cutoff [Hz]"; channel: "cutoff"; range: 100-10000; default: 2000; scale: "logarithmic"}>
    k_res = chnget("res") ; <@WIDGET knob:{id: "knob_res"; label: "Resonance"; channel: "res"; range: 0-0.9; default: 0.5}>
    k_lfoRate = chnget("lfoRate") ; <@WIDGET knob:{id: "knob_lfo_rate"; label: "LFO Rate [Hz]"; channel: "lfoRate"; range: 0.1-10; default: 0.5}>
    k_lfoDepth = chnget("lfoDepth") ; <@WIDGET knob:{id: "knob_lfo_depth"; label: "LFO Depth"; channel: "lfoDepth"; range: 0-5000; default: 1500}>
    k_revMix = chnget("revMix") ; <@WIDGET slider:{id: "slider_rev"; label: "Reverb Mix"; channel: "revMix"; range: 0-1; default: 0.4}>
    k_ampDb = chnget("amp") ; <@WIDGET slider:{id: "slider_amp"; label: "Master Amp [dB]"; channel: "amp"; range: -60-0; default: -3}>

    k_amp = ampdb(k_ampDb)

    a_osc = vco2(0.5, k_freq)
    k_lfo = oscili(k_lfoDepth, k_lfoRate)
    a_filtered = moogladder(a_osc, k_cutoff + k_lfo, k_res)

    a_revL, a_revR = freeverb(a_filtered, a_filtered, k_revMix, 0.5)
    outs(a_revL * k_amp, a_revR * k_amp)
endin
</CsInstruments>
<CsScore>
i 1 0 z
</CsScore>
</CsoundSynthesizer>
