'use strict';

// Stato sempre a vista: riquadri, fascia in alto, riga a sinistra, e i pannelli di «Sistema»
// per servizio, controllo automatico e avvisi per mail.

const MINUTE = 60000;

function minutesSince(timestamp) {
  const then = Date.parse(timestamp);
  return Number.isNaN(then) ? null : Math.max(0, Math.floor((Date.now() - then) / MINUTE));
}

function ago(timestamp) {
  const m = minutesSince(timestamp);
  if (m === null) return '—';
  if (m < 1) return t('monitor.now');
  if (m < 60) return t('monitor.min_ago', { n: m });
  if (m < 48 * 60) return t('monitor.h_ago', { n: Math.floor(m / 60) });
  return t('monitor.d_ago', { n: Math.floor(m / 1440) });
}

function lasting(timestamp) {
  const m = minutesSince(timestamp);
  if (m === null) return '—';
  if (m < 1) return t('monitor.just_started');
  if (m < 60) return t(m === 1 ? 'monitor.min_one' : 'monitor.min_many', { n: m });
  if (m < 48 * 60) return t('monitor.hours', { n: Math.floor(m / 60) });
  return t('monitor.days', { n: Math.floor(m / 1440) });
}

function clock(timestamp) {
  const date = new Date(timestamp);
  return Number.isNaN(date.valueOf())
    ? '—'
    : date.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' });
}

function dayAndClock(timestamp) {
  const date = new Date(timestamp);
  return Number.isNaN(date.valueOf())
    ? '—'
    : date.toLocaleString(getLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function setCard(id, text, level) {
  const strong = $(id);
  if (!strong) return;
  strong.textContent = text;
  strong.parentElement.classList.remove('bad', 'warn');
  if (level) strong.parentElement.classList.add(level);
}

// Dice se l'ultimo invio di mail non è riuscito: un avviso che non arriva è un problema.
function emailWarning() {
  const mail = state.live?.email;
  if (!mail?.active || !mail.last || mail.last.ok) return null;
  return t('monitor.email_failed', { retry: mail.pending ? t('monitor.email_retrying') : '' });
}

function renderLive() {
  const live = state.live;
  if (!live) return;
  const finished = state.collection?.last_finished;
  $('last-reading').textContent = t('sidebar.last_reading', { value: finished ? ago(finished) : '—' });

  const recovered = (state.sources || []).some((s) => s.recovery);
  setCard('uptime', lasting(live.started_at), recovered ? 'bad' : '');
  $('card-uptime').querySelector('span').textContent = t('summary.uptime');

  const m = live.monitor;
  const text = m.state === 'off' ? t('monitor.off') : m.state === 'never' ? t('monitor.never') : ago(m.checked_at);
  setCard('last-check', text, m.state === 'stale' ? 'bad' : m.state === 'off' || m.state === 'never' ? 'warn' : '');

  const open = (state.problems || []).length;
  setCard('open-alerts', String(open), open > 0 ? 'bad' : '');

  if (open === 0) renderProblems([]);
}

// La fascia in alto quando non ci sono problemi: dice che tutto va bene, o perché non ci si può fidare.
function calmStatus(box) {
  const m = state.live?.monitor;
  const mail = emailWarning();
  box.replaceChildren();
  if (!m) {
    box.hidden = true;
    return;
  }
  let level = 'ok';
  let text;
  if (m.state === 'off') {
    level = 'stale';
    text = t('monitor.calm_off');
  } else if (m.state === 'stale') {
    level = 'stale';
    text = t('monitor.calm_stale', { age: m.age_minutes, every: m.minutes });
  } else if (m.state === 'never') {
    text = t('monitor.calm_never');
  } else {
    text = t('monitor.calm_ok', { time: clock(m.checked_at) });
  }
  if (mail && level === 'ok') level = 'stale';
  box.className = 'problems ' + level;
  box.append(element('span', text));
  if (level === 'stale' && (m.state === 'off' || m.state === 'stale')) {
    box.append(link(t('monitor.open_system'), '#system', 'link-button'));
  }
  if (mail) box.append(element('div', mail));
  box.hidden = false;
}

// ---------- pannelli di «Sistema» ----------

let serviceInfo = null;

function renderService(info) {
  serviceInfo = info;
  const badge = $('service-state');
  const detail = $('service-detail');
  const install = $('service-install');
  const restart = $('service-restart');
  badge.className = 'service-state';
  install.disabled = !info.supported;
  restart.disabled = !info.supported || !info.installed;
  if (!info.supported) {
    badge.textContent = t('system.service_unsupported');
    detail.textContent = t('system.service_unsupported_desc');
    return;
  }
  if (info.failed) {
    badge.classList.add('bad');
    badge.textContent = t('system.service_failed');
    detail.textContent = t('system.service_failed_desc');
  } else if (info.active) {
    badge.classList.add('ok');
    badge.textContent = t('system.service_active') +
      (info.since ? t('system.service_since', { duration: lasting(info.since) }) : '') +
      (info.restarts != null ? t('system.service_restarts', { n: info.restarts }) : '');
    detail.textContent = info.this_process ? t('system.service_this_proc') : t('system.service_manual_running');
  } else if (info.installed) {
    badge.classList.add('warn');
    badge.textContent = t('system.service_installed_stopped');
    detail.textContent = info.this_process ? '' : t('system.service_manual_hint');
  } else {
    badge.classList.add('warn');
    badge.textContent = t('system.service_not_installed');
    detail.textContent = t('system.service_not_installed_desc');
  }
  if (info.file) detail.textContent += (detail.textContent ? ' ' : '') + t('system.service_file', { path: info.file });
}

async function loadService() {
  try {
    renderService(await api('service'));
  } catch (error) {
    $('service-state').textContent = t('system.service_unavailable');
    $('service-detail').textContent = error.message;
  }
}

$('service-install').addEventListener('click', () =>
  perform($('service-install'), async () => {
    const question = serviceInfo?.installed
      ? t('system.service_confirm_reinstall')
      : t('system.service_confirm_install');
    if (!confirm(question)) return;
    const result = await api('service-install');
    renderService(result.service);
    showNotice(result.message);
  }),
);

$('service-restart').addEventListener('click', () =>
  perform($('service-restart'), async () => {
    if (!confirm(t('system.service_confirm_restart'))) return;
    await api('service-restart');
    const text = $('service-state');
    text.className = 'service-state warn';
    text.textContent = t('system.service_restarting');
    let wentDown = false;
    for (let i = 0; i < 60; i++) {
      await sleep(1000);
      try {
        const reply = await fetch(location.pathname, { cache: 'no-store' });
        if (reply.ok && wentDown) {
          location.reload();
          return;
        }
      } catch (_) {
        wentDown = true;
        text.textContent = t('system.service_restarting_down');
      }
    }
    text.className = 'service-state bad';
    text.textContent = wentDown
      ? t('system.service_restart_timeout')
      : t('system.service_restart_failed');
    loadService();
  }),
);

function fillMonitor() {
  const m = state.live?.monitor;
  if (!m) return;
  $('monitor-on').checked = m.enabled;
  $('monitor-minutes').value = m.minutes;
  showMonitorResult();
}

function showMonitorResult() {
  const m = state.live?.monitor;
  if (!m) return;
  if (m.state === 'off') {
    $('monitor-result').textContent = t('system.monitor_res_off');
  } else if (!m.checked_at) {
    $('monitor-result').textContent = t('system.monitor_res_never');
  } else {
    const time = dayAndClock(m.checked_at);
    $('monitor-result').textContent = m.open
      ? t(m.open === 1 ? 'system.monitor_res_one' : 'system.monitor_res_many', { time, n: m.open })
      : t('system.monitor_res_ok', { time });
  }
}

submitForm('monitor-form', async () => {
  const result = await api('monitor-save', {
    enabled: $('monitor-on').checked,
    minutes: Number($('monitor-minutes').value),
  });
  state.live = { ...state.live, monitor: result.monitor };
  renderLive();
  showMonitorResult();
  showNotice(result.message);
});

$('monitor-now').addEventListener('click', () =>
  perform($('monitor-now'), async () => {
    const result = await api('monitor-check');
    state.live = { ...state.live, monitor: result.monitor };
    await refresh();
    showMonitorResult();
    showNotice(result.message);
  }),
);

function showEmail(info) {
  $('email-from').value = info.from || '';
  $('email-to').value = (info.to || []).join(', ');
  $('email-page').value = info.page_url || '';
  $('email-limit').value = info.hourly_limit || 6;
  $('email-key').value = '';
  $('email-key-note').textContent = info.key_set ? t('system.email_key_set') : t('system.email_key_none');
  const last = info.last;
  if (last) {
    const pending = info.pending ? t('system.email_pending') : '';
    $('email-last').textContent = last.ok
      ? t('system.email_last_ok', { time: dayAndClock(last.at), pending })
      : t('system.email_last_err', { time: dayAndClock(last.at), error: last.error || '', pending });
  } else {
    $('email-last').textContent = info.configured ? t('system.email_none_yet') : '';
  }
  $('email-test').disabled = !info.active;
  $('email-off').disabled = !info.configured;
}

async function loadEmail() {
  try {
    showEmail(await api('email-status'));
  } catch (error) {
    $('email-last').textContent = error.message;
  }
}

submitForm('email-form', async () => {
  const result = await api('email-save', {
    key: $('email-key').value,
    from: $('email-from').value,
    to: $('email-to').value,
    page_url: $('email-page').value,
    hourly_limit: Number($('email-limit').value),
  });
  showEmail(result.email);
  showNotice(result.message);
});

$('email-test').addEventListener('click', () =>
  perform($('email-test'), async () => {
    try {
      const result = await api('email-test');
      showEmail(result.email);
      showNotice(result.message);
    } finally {
      loadEmail();
    }
  }),
);

$('email-off').addEventListener('click', () =>
  perform($('email-off'), async () => {
    if (!confirm(t('system.email_confirm_off'))) return;
    const result = await api('email-off');
    showEmail(result.email);
    showNotice(result.message);
  }),
);

// Chiamata quando si apre «Sistema».
function loadSystemPanels() {
  fillMonitor();
  loadService();
  loadEmail();
}

// «5 min fa» invecchia anche quando non arrivano dati nuovi.
setInterval(() => {
  if (state.live) renderLive();
}, 20000);
