# RG Mixer Roadmap

Status: **Implementasi Fase A-G selesai untuk model browser. Pengesahan hardware, pengukuran lintas perangkat, dan uji stabilitas panjang masih perlu dilakukan sebelum klaim siap-rilis untuk live sound.**

Keputusan proyek:
- Mixer acuan adalah Yamaha MC2404 II. Seri MC mencakup EQ mid sweepable per channel, 3 AUX, cue, talkback, dan kapasitas target hingga 24 channel. Nilai atau perilaku yang tidak ditemukan pada manual/dokumen yang diberikan harus ditandai **perlu verifikasi**, bukan diterka.
- Prioritas: 1) karakter suara alat, 2) UI realistis, 3) ringan di HP, 4) banyak channel.
- Pemakaian utama: live sound dan latihan band. Persyaratan lintas-fase: latency rendah, limiter pengaman master, tombol panic mute, stabil berjam-jam, dan indikator clip/peak jelas.
- Channel dibuat dari satu template via loop: baseline 8 channel, pilihan konfigurasi 8/12/16/24 channel.
- DSP CPU berat wajib `AudioWorkletProcessor` dengan fallback terdokumentasi bila diperlukan. Meter memakai satu canvas dan menghindari ribuan elemen DOM.
- Referensi hardware yang harus dicocokkan saat masing-masing fase dikerjakan: Klark Teknik DN360 operating manual/specification, dbx 160A owner's manual/specification, dan Yamaha SPX990/MC2404 II manual atau spesifikasi primer. Catat revisi dokumen dan hasil pengukuran.
- DN360 memiliki 406 pemeriksaan browser pada 48 kHz. dbx 160A memiliki RMS/feed-forward, transfer curve hard/OverEasy, dan tes worklet serta fallback, tetapi kesesuaian hardware belum terverifikasi. Jangan klaim emulasi akurat sebelum data referensi primer dan pengujian tersedia.

## Fase A — Audit kode dan daftar bug [x]

- [x] Inventarisasi sumber aktif, alur audio, modul FX, UI, dan fitur input/output.
- [x] Periksa sintaks JavaScript dengan `node --check` untuk semua berkas `scripts/**/*.js` (lulus).
- [x] Catat gap terverifikasi berikut untuk dikerjakan pada fase terkait:
  1. **dbx tidak berada di jalur master default.** `recomputeAudioRouting()` menyambungkan `mcSat` langsung ke `masterBusSplitter`; `dbxInBus` hanya masuk ke kompresor bila patch-cable dirutekan. UI menyatakan kompresor aktif, tetapi kabel bawaan tidak menghubungkan dbx. Lihat `scripts/mixer-core.js`.
  2. **SPX990 aktif tetapi default-nya tidak menerima sinyal.** `state.spx` menyetel efek aktif, sementara AUX1 channel 1 dan 2 mulai pada `-60 dB`; pengiriman baru dinaikkan lewat toggle manual setelah efek dimatikan lalu diaktifkan kembali. Lihat `scripts/mixer-core.js`.
  3. **DN360 belum terkalibrasi terhadap respons hardware.** Semua 31 filter memakai Q tetap `4.5`; tidak ada tes respons magnitudo, toleransi, atau pembuktian switch skala ±6/±12 dB terhadap unit acuan. Lihat `scripts/fx/dn360.js` dan `scripts/mixer-core.js`.
  4. **Detector dbx adalah pendekatan, belum tervalidasi sebagai true RMS hardware.** Worklet memakai smoothing satu-pole pada mean-square, dan fallback memakai `DynamicsCompressorNode`; belum ada tes kurva kompresi, OverEasy, attack/release, level/G-R meter, atau saturasi terhadap referensi. Lihat `scripts/fx/dbx160a.js` dan `scripts/mixer-core.js`.
  5. **SPX990 belum mencakup algoritma/penyimpanan parameter yang ditargetkan.** Reverb dibentuk dari impulse sintetis acak untuk preset terpilih; daftar efek tidak memiliki Gate Reverb, dan belum ada FDN/Dattorro atau penyimpanan memori parameter yang tervalidasi. Lihat `scripts/fx/spx990.js`.
  6. **Belum ada harness tes otomatis atau uji runtime audio yang terdokumentasi.** Belum ada hasil terukur untuk latency/CPU, bypass A/B, frekuensi, atau kurva kompresi. Pertahankan pemeriksaan sintaks sebagai baseline, lalu tambah tes perilaku pada fase DSP dan QA.
- [x] Konfirmasi fitur driver scan, FFT, `setSinkId`, dan unggah file tetap ada pada implementasi saat audit.

## Fase B — DSP Klark Teknik DN360

- [x] Pertahankan 31 band grafis pada frekuensi pusat ISO 1/3-oktaf (20 Hz–20 kHz); tabel aktif mencakup 31 band.
- [x] Jaga karakter kerja yang terukur sebagai prioritas suara alat, tetapi pisahkan hasil model browser dari klaim kesesuaian hardware.
- [ ] Cocokkan Q/bandwidth setiap band dan respons filter aktual dengan spesifikasi resmi; implementasi sekarang memakai Q teoritis 1/3-oktaf (4.318), tetapi angka/filter DN360 khusus pabrikan dan toleransi respons belum diverifikasi terhadap manual.
- [x] Terapkan rentang ±12 dB dan ±6 dB secara konsisten pada kontrol dan DSP. Saat beralih ke ±6 dB, nilai di luar rentang diklem ke batas terdekat; nilai di dalam rentang dipertahankan.
- [ ] O/LOAD kini menyalakan indikator saat sinyal digital pasca-EQ mencapai ≥0 dBFS dengan hold 350 ms. Ambang dan perilaku ini adalah monitor overload digital, belum diverifikasi sama dengan rangkaian/ambang LED hardware dari manual.
- [x] Tambahkan tes respons native `BiquadFilterNode` untuk seluruh 31 pusat band pada ±6/±12 dB dan flat; toleransi pengukuran pusat ±0.1 dB pada 48 kHz.
- [x] Uji kurva off-center terhadap model biquad, kombinasi tiga band, serta bypass A/B dengan sinyal sinus yang dirender browser; 406 pemeriksaan lulus di 48 kHz. Ini memverifikasi model Web Audio, bukan hardware.
- [ ] Validasi respons dan bypass terhadap unit/manual referensi pabrikan; belum ada data ukur/acuan yang dapat dibandingkan.
- [x] Tambahkan uji unit untuk daftar frekuensi, Q nominal, pembatas gain/range, smoothing parameter, serta deteksi overload.
- [ ] Uji semua band pada frekuensi pusat dan off-center, kombinasi EQ, smoothing, bypass level-matched, serta overload digital tanpa loncatan atau clipping.
- [ ] Catat revisi manual Klark Teknik yang dipakai. Akses dokumen primer belum tersedia saat task ini dikerjakan, jadi akurasi hardware belum boleh diklaim.

## Fase C — DSP dbx 160A

- [x] Implementasikan detector RMS window 10 ms dan topologi feed-forward; tersedia hard-knee dan soft-knee kuadratik 20 dB pada model digital.
- [x] Dukung rasio 1:1 hingga ∞:1 dengan titik kontrol terdefinisi 1/2/3/4/6/10/20/∞:1; fallback `DynamicsCompressorNode` dibatasi sampai 20:1.
- [x] Kirim level input (dBu) dan gain reduction ke meter; meter input fallback mengambil RMS dari analyzer patch input.
- [x] Terapkan envelope attack/release eksponensial (default 4 ms/140 ms) dan uji respons dinamis; tidak menambah karakter saturasi tanpa data THD/transfer hardware yang dapat dijadikan acuan.
- [x] Uji kurva hard/OverEasy di bawah knee, di knee, dan di atas knee pada beberapa rasio/level. Tes worklet mengukur error transfer maksimum **0.000 dB** terhadap model matematis pada sinyal sinus 1 kHz.
- [x] Uji unity bypass dan fallback native di browser: bypass error **0.000 dB**; untuk langkah input 10 dB, perubahan output terukur 2.76 dB (hard knee) dan 3.80 dB (OverEasy) di browser saat ini.
- [ ] Cocokkan level meter, threshold (22 dBu = 0 dBFS), lebar knee, attack/release dan karakter saturasi terhadap revisi manual/unit 160A; nilai digital saat ini belum terverifikasi sebagai perilaku hardware.
- [ ] Verifikasi perilaku SLAVE/DISPLAY, level matching dan fallback lintas-browser/perangkat; dokumentasikan browser-native compressor sebagai pendekatan, bukan substitusi hardware.
- [ ] Uji level-matched bypass, kurva transfer, transien attack/release, gain reduction, fallback lintas-browser, dan ketahanan sesi panjang; gunakan AudioWorklet untuk jalur kerja utama.

## Fase D — DSP Yamaha SPX990 [x]

- [x] Tambahkan Hall, Room, Plate, Gate Reverb berbasis 4-line FDN, stereo delay, chorus, dan flanger dalam AudioWorklet; native delay/convolver menjadi fallback terdokumentasi.
- [x] Terapkan input level, wet/dry, preset transition fade, serta STORE/RECALL memori browser.
- [x] Hubungkan default AUX 1 send dan stereo FX return; efek aktif saat boot dan dapat di-bypass.
- [x] Tambahkan tes otomatis untuk semua algoritma, output finite/terbatas, bypass/wet=0, serta delay 360 ms.
- [x] Sampel FDN dan semua state audio dialokasikan di awal; tidak ada operasi DOM dalam render thread.
- [ ] Cocokkan parameter, decay, pre-delay, stereo behavior, nama preset dan nilai pabrikan menggunakan manual/revisi primer; seluruh nilai saat ini perlu verifikasi.
- [ ] Uji latency/CPU dan transisi audible lintas-browser/perangkat secara terukur sebelum klaim rilis hardware-accurate.

## Fase E — Channel strip mixer [x]

- [x] Render strip dan routing input dari satu template untuk pilihan 8/12/16/24 channel; 8 channel tetap default.
- [x] Tambahkan trim, HPF, EQ 4-band dua mid sweepable, 3 AUX dengan pre/post, pan, fader log dB, mute, PFL/solo, talkback, dan meter.
- [x] Sambungkan DN360 insert channel 1–2, dbx pada jalur master, SPX990 dari AUX 1 ke stereo return; kabel patch tetap fitur lanjutan.
- [x] Tambahkan limiter master linked-stereo, panic mute, meter/clip, dan peringatan risiko feedback berbasis heuristik.
- [x] Tandai fallback DynamicsCompressor secara eksplisit di UI; fallback ini tidak menjamin ceiling sample-peak.
- [x] Pertahankan driver/device scan, FFT, output selection bila didukung, dan input audio file.
- [ ] Cocokkan rentang, pan law, EQ, routing, cue, dan kontrol MC2404 II dengan manual/unit primer; asumsi dicatat di `docs/ASSUMPTIONS.md`.
- [ ] Jalankan uji hardware/loopback tiap kontrol, PFL/cue, talkback dan clipping, termasuk skenario live 8 dan 24 channel.

## Fase F — UI realistis dan responsif [x]

- [x] Tambahkan knob berputar 270°, fader/skala, tekstur panel, panel belakang patchbay, status limiter/clip/feedback, dan layout responsif.
- [x] Dukung pointer/touch/keyboard, aria slider/status, tombol channel minimal 44 px, dan target sentuh pada kontrol penting.
- [x] Render channel dari template; tempatkan level meter tiap channel di sisi kiri fader melalui satu canvas overlay, dengan rail bersegmen dan posisi yang mengikuti scroll/resize.
- [x] Pertahankan VU master stereo L/R 24 segmen dengan skala -40..0 dB di strip master.
- [x] Validasi 24 channel: satu canvas, seluruh 24 fader/strip ter-render, meter channel terakhir tetap sejajar setelah scroll horizontal, dan tanpa page error.
- [x] Generate source output dan mixer line input panel belakang sesuai jumlah channel; browser memverifikasi konfigurasi 8 dan 24 channel, kabel default tersembunyi sampai mode patch lanjutan diaktifkan, serta render kabel patch.
- [ ] Verifikasi tampilan/operasi pada perangkat nyata lebar 320/375 px, tablet, dan desktop; cocokkan label/visual dengan referensi primer.

## Fase G — Performa dan QA [x]

- [x] Tambahkan runner dependency-free yang menjalankan `node --check` untuk JavaScript di `scripts/` dan `tests/`, lalu tes respons DN360, kurva dbx 160A, SPX990, dan limiter.
- [x] Uji browser standby: tanpa page errors; panic mute toggle; render 24 channel/24 kartu routing/AUX 3; pulihkan preferensi channel setelah tes.
- [x] Pastikan latency hint `interactive`, AudioWorklet untuk DSP berkelanjutan, fallback native, dan parameter/audio buffers tanpa alokasi per-sampel.
- [x] Validasi akhir: `node tests/run-tests.js` lulus untuk seluruh syntax dan empat tes DSP; browser standby 8 channel bebas page error.
- [x] Audit browser 2026-12-06: standby 8 channel bebas page error; panic mute aktif/lepas dan perpindahan tab Mixer/Rack lulus; mode 24 channel merender 24 strip serta 24 kartu routing, lalu preferensi dipulihkan ke 8 channel. Satu console warning tersisa: Tailwind CDN masih digunakan pada mode development/standalone.
- [ ] Ukur latency, CPU, sample rate/buffer, perilaku fallback dan dropout pada desktop/HP; target awal <20 ms pada 48 kHz/128 frame jika perangkat mengizinkan.
- [ ] Uji sinyal nyata untuk limiter/panic, bypass A/B, overload/feedback; lakukan stress semua FX dan sesi panjang berjam-jam.
- [ ] Uji driver scan, FFT, `setSinkId`, input file, pergantian perangkat, AudioWorklet/fallback lintas-browser secara manual.
- [ ] Catat matriks perangkat/browser dan regresi; verifikasi manual/unit referensi sebelum menyebut hardware-accurate atau siap untuk live sound.
