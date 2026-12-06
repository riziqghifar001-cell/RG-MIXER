# RG Mixer — Copilot Instructions

## Project stack and structure

- Standalone browser application built with HTML, CSS, vanilla JavaScript, and the Web Audio API. There is currently no package manifest or test runner.
- `index.html`: application markup and classic-script loading order.
- `styles.css`: console, rack, and responsive presentation.
- `scripts/mixer-core.js`: mixer state, UI, device routing, and audio graph.
- `scripts/fx/`: DN360, dbx 160A, and SPX990 DSP modules.
- `scripts/ui/`: reusable UI controls such as rotary knobs.
- `scripts/*-patch.js` and `scripts/*-audio.js`: focused extensions and compatibility behavior.
- `backups/`: historical snapshots; do not use these as the active implementation.

## Keputusan dan prioritas proyek

- Mixer acuan adalah Yamaha MC2404 II (seri MC). Target pengalaman perangkat mencakup EQ mid sweepable per channel, 3 AUX, cue, talkback, dan kapasitas hingga 24 channel. Jangan menebak parameter atau perilaku hardware yang belum tersedia pada dokumentasi/manual yang diberikan.
- Tandai spesifikasi, nilai preset, atau perilaku yang belum terverifikasi sebagai **perlu verifikasi**; jangan mengklaim hardware-accurate tanpa manual/revisi primer dan pengujian terukur.
- Prioritas implementasi, berurutan: 1) karakter suara alat, 2) UI realistis, 3) ringan di HP, 4) banyak channel.
- Sasaran pemakaian adalah live sound dan latihan band. Wajib mempertahankan: latency rendah, limiter pengaman master, tombol panic mute, stabilitas berjam-jam, serta indikator clip/peak yang jelas.
- Channel dibuat dari satu template yang dirender melalui loop. Mulai dari 8 channel dan dukung kenaikan hingga 24 channel tanpa duplikasi struktur UI manual.
- Urutan pekerjaan adalah Fase A (selesai), B DN360, C dbx 160A, D SPX990, E channel strip MC2404 II, F UI realistis, dan G performa/QA.

## Code and DSP conventions

- Preserve the existing browser APIs and classic-script integration unless a task specifically requires an architectural change. Keep public globals and inline-handler entry points compatible.
- Keep changes surgical, use existing naming/formatting patterns, validate input, and surface failures through the existing explicit UI/error paths. Do not silently hide operational errors.
- Do not add heavy frameworks or dependencies. Keep ordinary UI/control logic on the main thread; put sustained, sample-by-sample or otherwise CPU-heavy DSP in `AudioWorkletProcessor`, with a documented fallback only where needed.
- Keep Web Audio graph changes safe across rerouting and context lifecycle. Smooth parameter changes with `AudioParam` automation where appropriate; avoid allocations and DOM work in the audio render thread.
- Never remove or regress driver scanning, FFT/spectrum display, `AudioContext.setSinkId` output selection, or local audio-file input.
- For hardware emulation, use the relevant manufacturer manual/specification as the source of truth. Do not present an approximation as hardware-accurate until measurable behavior has been checked.
- Add focused DSP tests when changing DSP: verify frequency response, compressor transfer curve, or other relevant output—not just implementation constants.
- For sustained sample-by-sample DSP, use `AudioWorkletProcessor`; keep ordinary UI/control logic on the main thread and provide a documented fallback only when needed.
- Metering should use a single canvas and avoid adding/repainting thousands of DOM elements. Protect the master bus with a limiter and expose a plainly identifiable panic mute action.
- Preserve low-latency operation and long-running stability for live use; review allocations, graph churn, timers, and worklet/UI update paths before and during changes.
- Implement channel UI from a shared channel template/loop, not a hand-authored block per channel. Preserve a working 8-channel baseline while keeping the model and routing ready for 24 channels.
- Keep documentation and code in sync. Update `docs/ROADMAP.md` after every completed task, including status, verification, and remaining gaps.

## Delivery and efficiency

- Work on several directly related files in one coherent change where appropriate; avoid repeating unchanged code in explanations.
- Run the smallest relevant validation command. For this dependency-free project, at minimum run `node --check` on changed JavaScript; run browser/audio checks when the change affects runtime behavior.
- Do not overwrite unrelated user changes or historical backups.
