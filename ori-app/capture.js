const form = document.querySelector('#waitlist-form');
const status = document.querySelector('#waitlist-status');
const submit = form.querySelector('button');

document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (event) => {
    const target = document.getElementById(link.getAttribute('href').slice(1));
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({behavior: 'smooth', block: 'start'});
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  });
});

if (window.location.hash) {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  status.textContent = 'Enviando…';
  submit.disabled = true;
  try {
    const response = await fetch('/api/waitlist', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.code || 'waitlist_failed');
    if (result.created === true) {
      if (typeof window.fbq === 'function') window.fbq('track', 'Lead');
      if (typeof window.gtag === 'function') window.gtag('event', 'generate_lead', {method: 'waitlist'});
    }
    window.location.assign('/lista/sucesso');
  } catch (error) {
    status.textContent = error.message === 'invalid_input'
      ? 'Confira seus dados e tente novamente.'
      : 'Não conseguimos confirmar sua inscrição agora. Tente novamente em instantes.';
    submit.disabled = false;
  }
});
