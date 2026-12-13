const form = document.querySelector('#waitlist-form');
const status = document.querySelector('#waitlist-status');
const submit = form.querySelector('button');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.consent = form.elements.consent.checked;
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
    form.reset();
    form.hidden = true;
    status.textContent = 'Você está na lista! O convite chega em primeira mão.';
  } catch (error) {
    status.textContent = error.message === 'invalid_input'
      ? 'Confira seus dados e tente novamente.'
      : 'Não conseguimos confirmar sua inscrição agora. Tente novamente em instantes.';
    submit.disabled = false;
  }
});
