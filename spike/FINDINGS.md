# PDF spike findings

Run: `node spike/pdf-spike.mjs`
Capped run: `powershell -NoProfile -File spike/run-capped.ps1 -LimitMB 1024 -Command "node spike/pdf-spike.mjs"`

## Question 1 - do Sinhala and Tamil render correctly?

**Yes.** Chromium shapes both scripts correctly in the PDF.

Verified on hard cases, not just plain text:
- Sinhala conjuncts and the ra-form: `ප්‍රමාණය`, `යන්ත්‍ර`, `අලුත්වැඩියාව`
- Tamil ligatures: `குளிரூட்டி`, `மொத்தத் தொகை`, `காலாவதியாகும்`
- No dotted circles, no tofu boxes, correct vowel-sign placement on both sides of the base.

See `out/quote-sample.png` for the rendering and `out/quote-sample.pdf` for the PDF.

## Question 2 - does it fit on a ~1 GB VPS?

**Yes, with room to spare.** Measured under a hard Windows job-object memory cap:

| Hard cap | Result | Peak working set |
|---------:|:-------|-----------------:|
| 1024 MB  | PASS   | ~225 MB |
|  512 MB  | PASS   | ~225 MB |
|  384 MB  | PASS   | ~226 MB |
|  256 MB  | **FAIL** (browser killed) | - |

So one PDF render needs roughly **225 MB resident, and breaks somewhere between 256 and 384 MB**.
On a 1 GB VPS that leaves roughly 600 MB for Node, SQLite and the OS. Comfortable,
provided we keep **one** browser instance alive and reuse it rather than launching per request.

Timings on a warm browser: **~650-840 ms end to end** per PDF. Launch is a one-off ~230 ms.

## The Type3 trap - the important finding

The first working version produced a **324 KB** PDF for one A4 page. The cause:

> Chromium's PDF writer (Skia) can only embed a font as a real TrueType program when it
> can hand over the original sfnt bytes. Given a **variable font rendered at a non-default
> weight**, it cannot - so it emits a **Type3** font, which draws every glyph as its own
> vector procedure.

It still *looks* perfect and the text is still selectable, but the file balloons.

Bisecting found the trigger was **`font-weight: 700`** specifically - regular text was fine
because 400 is the variable font's default instance and needs no variation applied. Any bold
text (including `<th>`, which is bold by default) tipped each font into Type3.

Both obvious "fixes" failed:
- the variable TTFs from the `google/fonts` repo - variable, so Type3
- the per-weight woff2 from the Google Fonts CSS API - **also variable**, so still Type3

The fix that worked: **instance the variable fonts into true static faces at build time**
with fonttools (`scripts/build-fonts.py`), pinning `wght` to 400 and 700 and freezing the
other axes (`wdth`, `opsz`).

| | PDF size | Fonts |
|---|---:|---|
| variable fonts | 324 KB | 36 Type3, 0 embedded TrueType |
| **static instances** | **45 KB** | **0 Type3, 6 embedded TrueType (CID)** |

**A 7x smaller PDF**, which matters when the customer downloads it on mobile data.

`fonts.css` also sets `font-synthesis: none`, so the browser can never fake a bold face -
a synthesised bold cannot be embedded either and would silently reintroduce Type3.

## Decisions this locks in

1. Keep Playwright. It works, it fits, and it is the only option that shapes both scripts correctly.
2. Fonts are **vendored and static**. Never load fonts from Google at runtime; never ship a variable font to the PDF renderer.
3. The server keeps **one** long-lived browser instance. Launching per request would multiply the 225 MB.
4. A 1 GB VPS is enough, but add **1 GB of swap** as a safety margin for concurrent renders.
