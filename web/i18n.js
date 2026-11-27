'use strict';

const LOGLEM_LANGUAGES = [
  { code: 'en', name: 'English', locale: 'en-US' },
  { code: 'it', name: 'Italiano', locale: 'it-IT' },
  { code: 'de', name: 'Deutsch', locale: 'de-DE' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'fr', name: 'Français', locale: 'fr-FR' },
  { code: 'pt', name: 'Português', locale: 'pt-PT' },
];

const LANG_STORAGE_KEY = 'loglem-language';
const i18nCatalogCache = new Map();
let currentLanguage = 'en';
let currentCatalog = {};

function isSupportedLanguage(code) {
  return LOGLEM_LANGUAGES.some((l) => l.code === code);
}

function detectBrowserLanguage() {
  const candidates = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || 'en'];
  for (const raw of candidates) {
    const code = String(raw || '').toLowerCase().split('-')[0];
    if (isSupportedLanguage(code)) return code;
  }
  return 'en';
}

function getLocale() {
  return LOGLEM_LANGUAGES.find((l) => l.code === currentLanguage)?.locale || 'en-US';
}

function t(key, vars) {
  let text = Object.hasOwn(currentCatalog, key) ? currentCatalog[key] : key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll('{' + k + '}', String(v ?? ''));
    }
  }
  return text;
}

function siteDisplayName(site) {
  if (!site) return '';
  if (site.id === 'server') return t('common.server_site');
  if (site.id === '~') return t('common.unsorted_logs');
  return site.name;
}

async function loadI18nCatalog(code) {
  const target = isSupportedLanguage(code) ? code : 'en';
  if (i18nCatalogCache.has(target)) return i18nCatalogCache.get(target);
  const response = await fetch('i18n/' + target + '.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Failed to load language ' + target);
  const data = await response.json();
  i18nCatalogCache.set(target, data);
  return data;
}

function applyDomI18n(root = document) {
  document.documentElement.lang = currentLanguage;
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  }
  for (const el of root.querySelectorAll('[data-i18n-aria]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    el.title = t(el.dataset.i18nTitle);
  }
  for (const el of root.querySelectorAll('[data-nav]')) {
    const page = el.dataset.nav;
    const key = page === 'sources' ? 'sources' : page;
    el.title = t('page.' + key + '.subtitle');
  }
  const select = document.getElementById('lang-select');
  if (select && select.value !== currentLanguage) select.value = currentLanguage;
}

function populateLangSelect(select) {
  if (!select || select.dataset.populated) return;
  select.replaceChildren(...LOGLEM_LANGUAGES.map((l) => new Option(l.name, l.code)));
  select.value = currentLanguage;
  select.dataset.populated = '1';
}

async function setLanguage(code, options = {}) {
  const target = isSupportedLanguage(code) ? code : 'en';
  const persistLocal = options.persistLocal !== false;
  const persistServer = options.persistServer === true;
  currentCatalog = await loadI18nCatalog(target);
  currentLanguage = target;
  if (persistLocal) {
    try { localStorage.setItem(LANG_STORAGE_KEY, target); } catch (_) {}
  }
  applyDomI18n();
  if (persistServer && typeof api === 'function' && !document.body.classList.contains('reader')) {
    api('language', { language: target }).catch(() => {});
  }
  window.dispatchEvent(new CustomEvent('loglem:language-changed', { detail: { language: target } }));
}

function openLanguagePicker(initialCode) {
  const dialog = document.getElementById('language-dialog');
  if (!dialog) return Promise.resolve();
  return new Promise((resolve) => {
    const grid = document.getElementById('language-picker-grid');
    let selected = isSupportedLanguage(initialCode) ? initialCode : 'en';
    const renderButtons = () => {
      grid.replaceChildren(...LOGLEM_LANGUAGES.map((l) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lang-choice' + (l.code === selected ? ' selected' : '');
        btn.textContent = l.name;
        btn.title = t('lang.label') + ' · ' + l.name;
        btn.setAttribute('aria-pressed', String(l.code === selected));
        btn.addEventListener('click', async () => {
          selected = l.code;
          await setLanguage(selected, { persistLocal: false, persistServer: false });
          renderButtons();
        });
        return btn;
      }));
    };
    renderButtons();
    const confirmBtn = document.getElementById('language-picker-confirm');
    const onConfirm = async () => {
      confirmBtn.disabled = true;
      try {
        await setLanguage(selected, { persistLocal: true, persistServer: true });
      } finally {
        confirmBtn.disabled = false;
        dialog.close();
        resolve();
      }
    };
    confirmBtn.onclick = onConfirm;
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      onConfirm();
    }, { once: true });
    dialog.showModal();
  });
}

async function initI18n(options = {}) {
  let stored = null;
  try { stored = localStorage.getItem(LANG_STORAGE_KEY); } catch (_) {}
  const serverLang = isSupportedLanguage(options.serverLanguage) ? options.serverLanguage : null;
  const localLang = isSupportedLanguage(stored) ? stored : null;
  const initial = localLang || serverLang || detectBrowserLanguage();

  await setLanguage(initial, { persistLocal: false, persistServer: false });

  const select = document.getElementById('lang-select');
  if (select) {
    populateLangSelect(select);
    if (!select.dataset.bound) {
      select.dataset.bound = '1';
      select.addEventListener('change', () => {
        setLanguage(select.value, {
          persistLocal: true,
          persistServer: options.allowServerPersist !== false,
        });
      });
    }
  }

  if (options.showPickerIfUnset && !localLang && !serverLang) {
    await openLanguagePicker(initial);
  }
}
