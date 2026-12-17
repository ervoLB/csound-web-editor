<CsoundSynthesizer>
<CsOptions>
-odac
</CsOptions>
<CsInstruments>
;<@INSTRUMENT: {name: "Button States"; description: "Press-and-hold and momentary buttons that start and stop other instruments."; tags: "buttons, control, basics"}>

sr = 48000
ksmps = 64
nchnls = 2
0dbfs = 1

instr 1 ; Main controller instrument
    ; Buttons output 1 while pressed and 0 when released.
    k_hold = chnget("btn_hold") ; <@WIDGET button:{id: "btn_hold"; label: "Hold Me"; channel: "btn_hold"}>
    k_click = chnget("btn_click") ; <@WIDGET button:{id: "btn_click"; label: "Click Me"; channel: "btn_click"}>

    ; Hold button toggles a continuous tone on instrument 2.
    k_holdChange = changed(k_hold)
    if (k_holdChange == 1) then
        if (k_hold == 1) then
            schedulek(2, 0, -1)
        else
            turnoff2(2, 0, 1)
        endif
    endif

    ; Click button plays a short beep on instrument 3.
    k_clickChange = changed(k_click)
    if (k_clickChange == 1) && (k_click == 1) then
        schedulek(3, 0, 0.5)
    endif
endin

instr 2 ; Continuous sine (triggered by Hold)
    k_env = linsegr(0, 0.1, 1, 0.1, 0)
    a_sig = oscili(0.4 * k_env, 440)
    outs(a_sig, a_sig)
endin

instr 3 ; Short beep (triggered by Click)
    a_env = expseg(0.001, 0.01, 1, p3 - 0.01, 0.001)
    a_sig = oscili(0.4 * a_env, 880)
    outs(a_sig, a_sig)
endin
</CsInstruments>
<CsScore>
i 1 0 z
</CsScore>
</CsoundSynthesizer>
