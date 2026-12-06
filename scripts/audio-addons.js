
/* ZQ-PRO-ADDONS */
(function () {
  // Spasi = AKTIFKAN / STANDBY audio (diabaikan saat fokus di input, select, atau tombol)
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space' || e.repeat) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' || (t && t.isContentEditable)) return;
    e.preventDefault();
    if (typeof toggleAudioEngine === 'function') toggleAudioEngine();
  });
  // Driver audio dicolok/dicabut: daftar perangkat diperbarui otomatis
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', function () {
      if (typeof scanAudioHardware === 'function') scanAudioHardware(false).catch(function () {});
    });
  }
  // Lepas stream mikrofon/sistem saat tab ditutup
  window.addEventListener('pagehide', function () {
    Object.values(dsp.ch || {}).forEach(function (c) {
      if (c && c.activeStream) c.activeStream.getTracks().forEach(function (t) { t.stop(); });
    });
    if (dsp.talkbackStream) dsp.talkbackStream.getTracks().forEach(function (track) { track.stop(); });
  });
  // Error promise yang lolos ditampilkan sebagai toast, tidak diam
  window.addEventListener('unhandledrejection', function (e) {
    if (typeof showToast === 'function') showToast('Error: ' + ((e.reason && e.reason.message) || e.reason));
  });
})();
