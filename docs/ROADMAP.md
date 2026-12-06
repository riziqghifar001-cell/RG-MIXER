# RG Mixer Roadmap

Status: **Fase A selesai; Fase B berikutnya.** Spesifikasi di bawah adalah target implementasi dan kriteria penerimaan; sebelum menyatakan emulasi akurat, cocokkan nilai/detail rangkaian dengan dokumentasi primer pabrikan: Klark Teknik DN360 operating manual/specification, dbx 160A owner's manual/specification, dan Yamaha SPX990 owner's manual. Catat revisi dokumen yang dipakai saat fase terkait dikerjakan.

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

- [ ] Pertahankan 31 band grafis pada frekuensi pusat ISO 1/3-oktaf (20 Hz–20 kHz); cocokkan tabel dengan dokumentasi resmi DN360.
- [ ] Cocokkan Q/bandwidth setiap band dan respons filter aktual dengan spesifikasi resmi; dokumentasikan toleransi/penyimpangan Web Audio.
- [ ] Implementasikan rentang ±12 dB dan ±6 dB yang benar-benar konsisten pada kontrol dan DSP, termasuk transisi mode tanpa mengubah kurva tersimpan secara tak terduga.
- [ ] Implementasikan/validasi mode O/LOAD sesuai makna kontrol hardware pada manual.
- [ ] Tambahkan tes respons frekuensi untuk semua band dan kedua skala. Ukur sinyal sweep/transfer function; pusat band harus berada dalam ±0.5 dB dari gain yang diminta dan respons di luar bandwidth mengikuti toleransi yang dicatat dari referensi.
- [ ] Uji bypass A/B dan kombinasi band; laporkan frekuensi sampel, nilai Q, serta batas toleransi.

## Fase C — DSP dbx 160A

- [ ] Implementasikan deteksi level RMS, topologi feed-forward, dan respons OverEasy soft-knee sesuai manual; sediakan hard-knee saat OverEasy mati.
- [ ] Dukung rasio 1:1 hingga inf:1 dengan pemetaan kontrol yang terdefinisi; verifikasi titik knee dan slope output terhadap input.
- [ ] Kalibrasikan meter level dan gain reduction, termasuk perilaku SLAVE/DISPLAY jika dipertahankan di UI.
- [ ] Cocokkan attack/release dan karakter saturasi dengan referensi; dokumentasikan batas model digital.
- [ ] Jalankan tes transfer curve pada beberapa threshold/rasio, knee ON/OFF, dan level sinyal. Sertakan titik di bawah knee, di knee, dan di atas knee; ukur error maksimum terhadap kurva target yang didokumentasikan.
- [ ] Uji A/B bypass, level matching, stabilitas sinyal, serta fallback browser bila AudioWorklet tidak tersedia.

## Fase D — DSP Yamaha SPX990

- [ ] Sediakan Hall, Room, Plate, Gate Reverb, delay, chorus, dan flanger dengan algoritma FDN/Dattorro atau model yang dipilih dan dijelaskan per efek.
- [ ] Cocokkan parameter, rentang, nilai preset, wet/dry, dan stereo behavior dengan manual/preset resmi.
- [ ] Tambahkan parameter memory/preset recall yang stabil dan tidak menimbulkan loncatan level atau state yang hilang.
- [ ] Uji impulse response, waktu decay, pre-delay, feedback/delay time, respons modulasi, stereo correlation, serta CPU.
- [ ] Uji bypass A/B dan transisi antar-preset tanpa click, runaway feedback, atau clipping.

## Fase E — Channel strip mixer

- [ ] Pertahankan sedikitnya 8 channel dan implementasikan trim/gain, HPF, EQ 4-band, aux, pan law, fader taper logaritmik, mute/solo, dan meter dengan rentang/kalibrasi yang jelas.
- [ ] Pastikan semua outboard terpasang, aktif, dan benar-benar berada di jalur sinyal default; validasi jalur normal dan patch-panel insert/send/return.
- [ ] Uji tiap kontrol pada rentang minimum, tengah, maksimum; uji mute/solo, aux pre/post-fader sesuai spesifikasi, pan ekstrem/tengah, dan clipping.
- [ ] Pertahankan semua sumber input dan fitur pemilihan perangkat yang sudah berjalan.

## Fase F — UI realistis dan responsif

- [ ] Terapkan knob 270°, fader dengan taper/skala hardware, tekstur panel/chassis, indikator/status yang jelas, dan panel belakang yang konsisten dengan routing audio.
- [ ] Pastikan kontrol dapat dioperasikan dengan pointer, sentuhan, keyboard, dan pembaca layar.
- [ ] Verifikasi layout pada lebar HP 320 px, 375 px, tablet, dan desktop; tidak ada kontrol kritis tertutup atau overflow yang tidak dapat diakses.
- [ ] Bandingkan tampilan dan label dengan foto/manual hardware yang menjadi referensi.

## Fase G — Performa dan QA

- [ ] Ukur dan dokumentasikan latency input-ke-output, sample rate, buffer, CPU, dan kondisi perangkat/browser pada desktop serta HP.
- [ ] Target awal desktop: latency terukur <20 ms pada 48 kHz/128-frame jika browser/perangkat mengizinkan; catat pengecualian dan jangan mengklaim hasil lintas-perangkat tanpa pengukuran.
- [ ] Jalankan tes respons frekuensi dan kurva kompresi, bypass A/B level-matched, stress 8 channel + semua FX, serta uji sesi panjang tanpa glitch/error.
- [ ] Verifikasi driver scan, FFT/spectrum, `setSinkId`, input file, pergantian perangkat, dan fallback AudioWorklet pada browser yang didukung.
- [ ] Catat matriks browser/perangkat, hasil uji, bug tersisa, dan regresi sebelum rilis.
