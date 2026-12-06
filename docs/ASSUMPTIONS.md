# RG Mixer assumptions

These are implementation defaults, not claims of Yamaha, Klark Teknik, or dbx hardware accuracy. Every item below is **perlu verifikasi** against primary manuals, revisions, and measurements before treating this model as hardware-accurate or relying on it for a live show.

## Channel strip and routing

- The UI defaults to 8 channels and offers 12/16/24 as software configurations; **perlu verifikasi** against any specific MC2404 II revision.
- Channel trim -60 to +20 dB; four EQ bands ±15 dB with sweepable mids; HPF 20–300 Hz. These software ranges are **perlu verifikasi**.
- AUX send range -60 to +10 dB; default post-fader with per-channel pre/post toggles. Channel 1/2 AUX 1 sends start at -10/-12 dB to feed the default SPX990 route. Ranges, tap points, and defaults are **perlu verifikasi**.
- Fader range -60 to +10 dB with linear-in-dB position curve. Pan law and EQ curves use browser Web Audio behavior. Both are **perlu verifikasi**.
- DN360 is inserted on channels 1 and 2. Band Q, exact response, overload threshold, and range-switch behavior are **perlu verifikasi** against a documented manual/unit revision.
- Cue/PFL is software monitoring through the browser-selected output; no independently selectable physical cue/headphone bus is present. Intended MC2404 II routing is **perlu verifikasi**.

## Outboard DSP

- SPX990 Hall, Room, Plate, and Gate use a four-line FDN; delay, chorus, and flanger are digital models, not confirmed Yamaha algorithms/factory presets. Algorithms and values are **perlu verifikasi**.
- SPX preset parameter values, stereo behavior, memory semantics, and 360 ms delay are implementation choices, **perlu verifikasi** against an SPX990 manual.
- dbx 160A uses a 10 ms RMS window, feed-forward gain reduction, and 22 dBu-to-0 dBFS reference. Threshold, knee, attack/release, ratio mapping, and fallback behavior are **perlu verifikasi** against a 160A.
- Master limiting targets -1 dBFS with 2 ms linked-stereo lookahead and 80 ms release in AudioWorklet. Without AudioWorklet, native DynamicsCompressor fallback is approximate and does not guarantee a sample-peak ceiling; the fallback is visibly identified in the UI.

## Safety and browser operation

- Feedback warning is a heuristic from active inputs, AUX sends, and master level, not acoustic feedback detection; its threshold/usefulness is **perlu verifikasi**.
- Panic mute attenuates the software master path, but cannot replace physical mute switches, an external limiter, or sound-check procedures.
- AudioWorklet is preferred for sustained DSP. Browser/device fallback, end-to-end latency, CPU, and multi-hour stability have not been measured across a device matrix; targets are **perlu verifikasi**.
- Safari/iOS without `AudioContext.setSinkId()` uses system default output. Enumeration and talkback depend on browser support and user permission.
- Tailwind CSS and fonts are loaded from external CDNs; a network connection is required for the current styling/font setup.

## Release verification still required

- Capture the exact MC2404 II, DN360, dbx 160A, and SPX990 manual revisions used for comparison.
- Measure response/transfer curves and level matching against documented references.
- Test browser/device audio routing, fallback behavior, latency, CPU, and 24-channel load on supported desktop and mobile devices.
- Run long-duration and live-loopback tests for limiter behavior, mute response, feedback, dropout, and memory/timer stability.
