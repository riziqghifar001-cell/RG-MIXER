# RG Mixer

Browser-based live/ rehearsal mixer using Web Audio. Start with **AKTIFKAN AUDIO**, select channel inputs, then set gain, EQ, AUX, pan, and faders. **PANIC MUTE** immediately mutes the master output. Audio device scanning and microphone talkback require user permission; device selection and microphone access need a secure context (HTTPS or localhost).

## Test

Requires Node.js; no package install is needed:

```powershell
node tests\run-tests.js
```

The runner checks syntax for every JavaScript file under `scripts\` and `tests\`, then runs the DN360, dbx 160A, SPX990, and master limiter DSP tests.

## Deploy to Vercel

1. Import this project directory/repository in Vercel.
2. Select **Other** as the framework preset.
3. Leave the build command empty and set the output directory to `.` (project root).
4. Deploy; the application is served as a static site.

The page currently loads Tailwind CSS and fonts from CDNs, so those styles require an internet connection. Hardware parameters and performance across devices are not certified; see [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Manual smoke test

1. Open the deployed HTTPS page and verify the default 8-channel mixer and standby state.
2. Activate audio, select a source, and verify channel/master meters and the spectrum display.
3. Adjust EQ, AUX 1/2/3 pre/post, pan, mute/PFL, and confirm the SPX990 and dbx 160A controls respond.
4. Test **PANIC MUTE**, then release it; check clip/limiter/feedback indicators and device scan/output selection.
5. Upload and play an audio file, then switch to 24 channels and verify the channel strips and routing controls.
