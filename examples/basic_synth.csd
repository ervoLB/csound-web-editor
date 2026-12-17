<CsoundSynthesizer>
<CsOptions>
-odac
</CsOptions>
<CsInstruments>
;<@INSTRUMENT: {name: "Basic Synth"; description: "A simple sine synthesizer with vibrato, controlled by three knobs."; tags: "basics, synth, knobs"}>

sr = 48000
ksmps = 64
nchnls = 2
0dbfs = 1

instr 1
    ; k_freq accesses the knob widget's value via the "freq" channel.
    k_freq = chnget("freq") ; <@WIDGET knob:{id: "knob_freq"; label: "Frequency [Hz]"; channel: "freq"; range: 100-1000; default: 440; scale: "logarithmic"}>
    ; Amplitude in decibels (dB), mapped from -60 to 0.
    k_ampDb = chnget("amp") ; <@WIDGET knob:{id: "knob_amp"; label: "Amplitude [dB]"; channel: "amp"; range: -60-0; default: -3}>
    ; Depth of the 5 Hz vibrato.
    k_vibDepth = chnget("vibDepth") ; <@WIDGET knob:{id: "knob_vib"; label: "Vibrato Depth"; channel: "vibDepth"; range: 0-20; default: 5}>

    k_amp = ampdb(k_ampDb)
    k_vib = oscili(k_vibDepth, 5)
    a_out = oscili(k_amp, k_freq + k_vib)
    outs(a_out, a_out)
endin
</CsInstruments>
<CsScore>
i 1 0 z
</CsScore>
</CsoundSynthesizer>
