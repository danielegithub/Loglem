'use strict';

const form = document.getElementById('login-form');
const errorBox = document.getElementById('login-error');

window.addEventListener('loglem:language-changed', () => {
  document.title = t('login.title');
});

window.addEventListener('DOMContentLoaded', async () => {
  await initI18n({ allowServerPersist: false, showPickerIfUnset: false });
  document.title = t('login.title');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorBox.hidden = true;
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    const response = await fetch('api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: document.getElementById('login-user').value.trim(),
        password: document.getElementById('login-password').value,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || t('login.failed'));
    location.reload();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
  }
});
