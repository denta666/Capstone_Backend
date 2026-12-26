// Mengambil tautan Play Store dari server (PLAYSTORE_URL di .env). Tanpa tautan, tombol tetap "Segera hadir".
(() => {
  'use strict';
  document.getElementById('year').textContent = new Date().getFullYear();
  fetch('/api/v1/public/config', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      const url = cfg && cfg.playStoreUrl;
      if (typeof url !== 'string' || !url.startsWith('https://play.google.com/')) return;
      for (const id of ['play', 'play2']) {
        const a = document.getElementById(id);
        a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.classList.remove('disabled'); a.removeAttribute('aria-disabled');
        document.getElementById(`${id}-small`).textContent = 'Unduh di';
      }
      document.getElementById('cta-text').textContent = 'Unduh aplikasi EcoHome di Google Play.';
    })
    .catch(() => {});
})();
