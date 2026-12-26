(() => {
  'use strict';

  const params = new URLSearchParams(location.search);
  const token = (params.get('token') || '').trim();
  const form = document.getElementById('reset-form');
  const alertBox = document.getElementById('alert');
  const subtitle = document.getElementById('subtitle');
  const btn = document.getElementById('submit-btn');

  function show(type, text) {
    alertBox.className = `msg ${type}`;
    alertBox.textContent = text;
  }

  if (!token) {
    form.classList.add('hidden');
    subtitle.textContent = 'Tautan tidak lengkap.';
    show('err', 'Token reset tidak ditemukan. Silakan minta tautan baru dari aplikasi EcoHome.');
    return;
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const p1 = document.getElementById('pw1').value;
    const p2 = document.getElementById('pw2').value;
    if (p1.length < 8) return show('err', 'Kata sandi minimal 8 karakter.');
    if (p1 !== p2) return show('err', 'Konfirmasi kata sandi tidak cocok.');

    btn.disabled = true;
    alertBox.classList.add('hidden');
    try {
      const res = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ token, newPassword: p1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const m = data && data.message;
        show('err', Array.isArray(m) ? m.join(', ') : m || 'Gagal memperbarui kata sandi.');
        btn.disabled = false;
        return;
      }
      form.classList.add('hidden');
      subtitle.textContent = 'Selesai!';
      show('ok', 'Kata sandi berhasil diperbarui. Silakan kembali ke aplikasi EcoHome untuk masuk dengan kata sandi barumu.');
    } catch {
      show('err', 'Tidak dapat terhubung ke server. Coba lagi nanti.');
      btn.disabled = false;
    }
  });
})();
