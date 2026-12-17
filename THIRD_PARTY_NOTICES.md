# Third-party software

## Csound (LGPL-2.1)

This project does **not** include Csound. The player downloads the official Csound
WebAssembly build (`@csound/wasm-bin`, `lib/csound.wasm`) at runtime from
https://unpkg.com/@csound/wasm-bin/ (the exact version is pinned in
`src/player/engine/csoundRelease.json`).

Csound is free software licensed under the GNU Lesser General Public License,
version 2.1 or later: https://github.com/csound/csound/blob/master/COPYING.
Source code: https://github.com/csound/csound.

## Csound reference manual data

`src/player/editor/opcodes.json` (opcode names, one-line descriptions and syntax
lines used for autocomplete and hover help) is derived from the Csound
Reference Manual (https://csound.com/docs/manual/). The manual is distributed by
the Csound project under its own license; see the manual's copyright page.

## Personal Csound Portfolio (MIT)

Parts of the player, editor and Csound engine were originally developed in the
personal Csound Portfolio project (https://github.com/ervoLB/csound-portfolio)
and are reused here under its MIT licence. The portfolio's MIT copyright notice
applies to those portions.

## npm packages

React, CodeMirror and the other packages listed in `package.json` are
installed from npm under their own licenses (MIT unless stated otherwise in
each package).
