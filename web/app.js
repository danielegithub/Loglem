'use strict';

const $ = (id) => document.getElementById(id);
const token = document.querySelector('meta[name="loglem-token"]').content;

const REFRESH_MS = 2000;
const PAGE_KEYS = {
  rules: 'rules',
  inventory: 'inventory',
  sources: 'sources',
  site: 'site',
  'new-site': 'new_site',
  logs: 'logs',
  add: 'add',
  settings: 'settings',
  diagnostics: 'diagnostics',
  privacy: 'privacy',
  system: 'system',
  stats: 'stats',
};

function pageInfo(name) {
  const key = PAGE_KEYS[name] || 'sources';
  return [t('page.' + key + '.title'), t('page.' + key + '.subtitle')];
}

let state = { sources: [], sites: {}, collection: {} };
let view = 'sources';
let settingsSource = null;
let statusRequest = null;
let searching = false;
let lastSignature = '';
let searchSequence = 0;
let currentUserInfo = null;

// ---------- utilità ----------

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  if (tag === 'button' && text !== undefined) node.title = text;
  return node;
}

function link(label, href, className = 'button') {
  const a = element('a', label, className);
  a.href = href;
  const page = href.slice(1).split('/')[0];
  const pageKey = PAGE_KEYS[page];
  a.title = (pageKey ? t('page.' + pageKey + '.subtitle') : '') || label;
  return a;
}

function showNotice(message, isError = false) {
  const box = $('notice');
  box.textContent = message;
  box.className = isError ? 'error' : '';
  box.hidden = false;
}

function goToSources(message) {
  if (location.hash === '#sources') showNotice(message);
  else {
    window.addEventListener('hashchange', () => showNotice(message), { once: true });
    location.hash = '#sources';
  }
}

function hideNotice() {
  $('notice').hidden = true;
}

let sessionLocked = false;
const sessionRetryKey = 'loglem-session-retry';
async function recoverSession(restarted = false) {
  if (sessionLocked) return;
  sessionLocked = true;
  document.body.classList.add('session-locked');
  for (const panel of document.querySelectorAll('main, aside, dialog[open]')) {
    if (panel.tagName === 'DIALOG') panel.close();
    panel.inert = true;
    for (const control of panel.querySelectorAll('button, input, select, textarea')) control.disabled = true;
  }
  const dialog = $('session-block');
  $('session-message').textContent = restarted ? t('session.restarted') : t('session.changed');
  dialog.showModal();
  try {
    if (!sessionStorage.getItem(sessionRetryKey)) {
      sessionStorage.setItem(sessionRetryKey, '1');
      const page = await fetch(location.href, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (page.ok) {
        location.reload();
        return;
      }
    }
  } catch (_) {}
  $('session-message').textContent = t('session.failed');
}
$('session-block').addEventListener('cancel', event => event.preventDefault());
$('retry-session').onclick = () => location.reload();

async function api(path, data = {}) {
  if (sessionLocked) throw new Error(t('session.reload_required'));
  let response;
  try {
    response = await fetch('api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Loglem-Token': token },
      body: JSON.stringify(data),
    });
  } catch (_) {
    throw new Error(t('session.no_response'));
  }
  const type = response.headers.get('content-type') || '';
  const result = type.includes('application/json') ? await response.json() : null;
  if (response.status === 401 || result?.session_expired ||
      (response.status === 403 && !result && /session.*required/i.test(await response.text()))) {
    await recoverSession(result?.local_session === true);
    throw new Error(t('session.reconnecting'));
  }
  if (!result && !type.includes('application/json')) throw new Error(t('session.unexpected'));
  if (path === 'status' && response.ok) {
    try { sessionStorage.removeItem(sessionRetryKey); } catch (_) {}
  }
  if (!response.ok) {
    throw new Error(result.error || t('session.op_failed'));
  }
  return result;
}

// Disabilita il pulsante mentre l'azione è in corso e mostra eventuali errori.
async function perform(button, action) {
  const label = button.childElementCount === 0 ? button.textContent : null;
  button.disabled = true;
  if (label !== null) button.textContent = t('common.wait');
  button.setAttribute('aria-busy', 'true');
  try {
    await action();
  } catch (error) {
    const modal = button.closest('dialog[open]');
    if (modal) {
      let notice = modal.querySelector('[role=alert]');
      if (!notice) { notice = element('p', undefined, 'card-error'); notice.setAttribute('role', 'alert'); modal.append(notice); }
      notice.textContent = error.message;
    } else if (!sessionLocked) showNotice(error.message, true);
  } finally {
    button.disabled = sessionLocked;
    button.removeAttribute('aria-busy');
    if (label !== null) button.textContent = label;
  }
}

function formatSize(bytes) {
  if (bytes == null) return t('common.unavailable');
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function formatDate(value) {
  if (!value) return t('common.not_yet_available');
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleString(getLocale(), { timeZone: 'UTC' }) + ' UTC';
}

function sourceError(source) {
  return source.error || (source.phase === 'error' ? source.message : null);
}

// Restituisce [testo, classe CSS] per il badge di una sorgente.
function sourceBadge(source) {
  if (source.detached) return [t('badge.detached'), 'waiting'];

  if (!source.enabled) return [
    source.resume_at
      ? t('badge.paused_until', { date: new Date(source.resume_at * 1000).toLocaleString(getLocale()) })
      : t('badge.paused'),
    'waiting',
  ];
  if (sourceError(source)) return [t('badge.read_error'), 'error'];
  if (source.phase === 'collecting') return [t('badge.collecting'), 'waiting'];
  if (!source.last_collection) return [t('badge.first_read'), 'waiting'];
  return [t('badge.connected'), ''];
}

// Mette in evidenza nel testo le occorrenze della parola cercata.
function highlight(parent, text, query) {
  const needle = query.trim();
  if (!needle) {
    parent.textContent = text;
    return;
  }
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  let position = 0;
  while (position < text.length) {
    const found = lowerText.indexOf(lowerNeedle, position);
    if (found < 0) break;
    parent.append(text.slice(position, found));
    parent.append(element('mark', text.slice(found, found + needle.length)));
    position = found + needle.length;
  }
  parent.append(text.slice(position));
}

// ---------- elenco sorgenti ----------

// Le sonde del runtime possono essere lente: condividi la richiesta tra scheda e impostazioni.
const originalRetentionCache = new Map();

function originalRetentionNote(input, source) {
  const note = element('p', t('settings.origin_checking'), 'muted');
  if (source && (input.kind === 'file' || input.kind === 'folder')) {
    const key = JSON.stringify(['cleanup', source.source, input, source.remove_rotated, source.completed_dir, source.retention]);
    let cached = originalRetentionCache.get(key);
    if (!cached || Date.now() - cached.at > 60000) {
      cached = { at: Date.now(), result: api('cleanup', { name: source.source }).catch(() => null) };
      originalRetentionCache.set(key, cached);
    }
    cached.result.then((r) => {
      if (!r) { note.textContent = t('settings.origin_unavailable'); return; }
      const warns = r.notes.filter((n) => n.level === 'warn').map((n) => n.text);
      note.textContent = t('settings.origin_prefix') + r.headline + (warns.length ? ' ' + warns.join(' ') : '');
      note.className = r.level === 'warn' || warns.length ? 'card-warning' : 'muted';
    });
    return note;
  }
  const key = JSON.stringify([source?.source, input, source?.remove_rotated, source?.completed_dir]);
  let cached = originalRetentionCache.get(key);
  if (!cached || Date.now() - cached.at > 60000) {
    const request = source
      ? api('original-retention', { name: source.source })
      : api('preview-retention', input);
    cached = { at: Date.now(), result: request.catch(() => t('settings.config_unavailable')) };
    originalRetentionCache.set(key, cached);
  }
  cached.result.then((policy) => {
    note.textContent = policy;
  });
  return note;
}

function logKindLabel(kind) {
  const key = 'kind.' + kind;
  return Object.hasOwn(currentCatalog, key) ? t(key) : t('kind.other');
}

function assignLogButton(log) {
  const button = element('button', log.site ? t('site.move') : t('site.assign'), 'admin-only');
  button.title = t('tooltip.assign');
  button.type = 'button';
  button.setAttribute('aria-label', button.textContent + ' ' + log.label);
  button.onclick = () => {
    $('move-name').textContent = t('dialog.assign.selected', { name: log.label });
    $('move-log').dataset.source = log.source;
    $('move-site').replaceChildren(new Option(t('dialog.assign.choose'), ''), ...orderedSites()
      .filter(site => site.id !== log.site).map(site => new Option(siteDisplayName(site), site.id)));
    $('assign-dialog').showModal();
  };
  return button;
}
$('move-log').onsubmit = event => {
  event.preventDefault();
  perform(event.submitter, async () => {
    const site = $('move-site').value;
    await api('site-assign', { name: $('move-log').dataset.source, site });
    $('assign-dialog').close();
    await refresh(true);
    location.hash = '#site/' + site;
  });
};
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close();
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close', () => {
  dialog.querySelector('p.card-error[role=alert]')?.remove();
});

function siteCard(site, logs) {
  const card = element('article', undefined, 'source-card');
  const header = element('div', undefined, 'card-heading');
  const title = element('h3');
  title.append(link(siteDisplayName(site), '#site/' + site.id, 'text-link'));
  const errors = logs.filter(s => sourceError(s)).length;
  const attention = logs.some(s => sourceBadge(s)[1] || s.warning || s.recovery ||
    Date.now() - Date.parse(s.last_collection) > 15 * 60000 ||
    s.gaps.some(gap => Date.now() - Date.parse(gap.to) < 86400000));
  let badge = [t('badge.updated'), ''];
  if (errors) badge = [t('badge.errors', { n: errors }), 'error'];
  else if (!logs.length) badge = [t('badge.no_logs'), 'waiting'];
  else if (attention) badge = [t('badge.attention'), 'attention'];
  header.append(title, element('span', badge[0], 'badge ' + badge[1]));
  card.append(header);
  if (site.id === '~') card.append(element('p', t('site.unsorted_desc')));
  if (site.id === 'server') card.append(element('p', t('site.server_desc')));
  if (!logs.length) card.append(link(t('site.add_first'), '#add/' + site.id, 'button admin-only'));
  else {
    const list = element('ul', undefined, 'site-log-list');
    for (const log of logs) {
      const item = element('li');
      item.append(link(log.label, (document.body.classList.contains('reader') ? '#logs/' : '#settings/') + log.source, 'text-link'), document.createTextNode(' · ' + logKindLabel(log.log_kind)));
      if (site.id === '~') item.append(assignLogButton(log));
      if (log.gaps?.length && Date.now() - Date.parse(log.gaps[0].to) < 86400000) {
        item.append(element('small', t('site.gap_short'), 'card-warning'));
      }
      list.append(item);
    }
    card.append(list);
  }
  for (const log of logs.filter(s => sourceError(s))) {
    const problem = element('div', undefined, 'card-error');
    const raw = sourceError(log);
    const reason = raw.includes('os error 2') && ['file', 'folder'].includes(log.input.kind)
      ? t('site.path_missing') : raw;
    problem.append(element('strong', (log.label || log.source) + ': '),
      document.createTextNode(reason.length > 160 ? reason.slice(0, 160) + '…' : reason + ' '));
    problem.append(link(t('site.open_log'), '#settings/' + log.source, 'text-link'));
    card.append(problem);
  }
  if (logs.length) {
    const archive = logs.reduce((sum, s) => sum + s.archive_bytes, 0);
    const original = state.originals?.[site.id === '~' ? '' : site.id];
    if (original) card.append(element('p', t('site.originals_collecting', { size: formatSize(original.bytes) }) +
      (original.partial ? t('site.partial_measure') : '')));
    card.append(element('p', t('site.archive_size', { size: formatSize(archive) })));
  }
  if (!document.body.classList.contains('reader')) {
    for (const log of logs.filter(log => log.entries)) card.append(adviceNote(log));
  }
  return card;
}

let detailSignature = '';
let previewSignature = '';
let previewRequest = 0;

function siteLogRow(source) {
  const title = element('div');
  title.append(link(sourceOptionLabel(source), '#logs/' + source.source, 'text-link'),
    element('small', logKindLabel(source.log_kind)));
  title.append(element('small', source.origin, 'path'));
  const copies = copyLocations(source);
  const program = element('div', source.program || t('site.program_unknown'));
  program.append(element('small', source.format ? t('site.format_known', { format: source.format }) : t('site.format_waiting')));
  const rotation = element('div', rotationText(source));
  const policy = element('div', periodText(source.retention));
  policy.append(element('small', source.class || t('common.individual_rule')));
  const [label, style] = sourceBadge(source);
  const status = element('div');
  status.append(element('span', label, 'badge ' + style));
  if (source.last_collection) status.append(element('small', formatDate(source.last_collection)));
  for (const message of [sourceError(source), source.warning, source.recovery].filter(Boolean)) {
    status.append(element('small', message));
  }
  for (const gap of source.gaps.slice(0, 3)) {
    status.append(element('small', t('site.gap_detail', { from: formatDate(gap.from), to: formatDate(gap.to), reason: gap.reason }), 'card-warning'));
  }
  const history = element('details');
  history.dataset.key = 'history-' + source.source;
  history.append(element('summary', t('site.history')), element('small', t('site.lines_count', { n: source.entries })),
    element('small', t('site.first_line', { date: formatDate(source.earliest) })), element('small', source.message));
  status.append(history);
  const actions = element('div');
  actions.append(assignLogButton(source));
  if (source.log_kind === 'access') actions.append(link(t('site.stats'), '#stats/' + source.source, 'text-link'));
  actions.append(link(t('site.settings'), '#settings/' + source.source, 'text-link admin-only'));
  if (source.entries && !document.body.classList.contains('reader')) actions.append(adviceNote(source));
  return [title, program, rotation, copies, policy, status, actions];
}

function renderSite(id) {
  const site = id === '~' ? { id: '~', name: t('common.unsorted_logs') } : Object.hasOwn(state.sites, id) && state.sites[id];
  $('page-title').textContent = site ? siteDisplayName(site) : t('site.not_found');
  document.title = 'Loglem · ' + $('page-title').textContent;
  const logs = state.sources.filter(s => s.site === (id === '~' ? '' : id));
  const signature = JSON.stringify([currentLanguage, id, site, logs]);
  updateCopyScope(id, !!site && !!logs.length, logs);
  if (signature === detailSignature) return;
  detailSignature = signature;
  const actions = $('site-actions');
  actions.replaceChildren();
  const opened = new Set([...$('site-logs').querySelectorAll('details[open]')].map(d => d.dataset.key));
  $('site-logs').replaceChildren();
  if (!site) {
    $('site-preview').hidden = true;
    return;
  }
  actions.append(link(t('site.add_log'), id === '~' ? '#add' : '#add/' + id, 'button primary admin-only'));
  if (logs.length) {
    actions.append(link(t('site.search_in'), '#logs/site/' + id));
    tabulate('site-logs', [
      t('site.col.log'), t('site.col.program'), t('site.col.rotation'),
      t('site.col.copies'), t('site.col.retention'), t('site.col.status'), t('site.col.actions'),
    ], logs.map(siteLogRow));
    for (const detail of $('site-logs').querySelectorAll('details')) detail.open = opened.has(detail.dataset.key);
  } else {
    $('site-logs').append(element('p', t('site.none')));
  }
  refreshSitePreview(id, logs);
}

async function refreshSitePreview(id, logs) {
  const signature = JSON.stringify([currentLanguage, id, logs.map(s => [s.source, s.entries, s.earliest])]);
  if (signature === previewSignature) return;
  previewSignature = signature;
  const request = ++previewRequest;
  const panel = $('site-preview');
  panel.hidden = !logs.some(s => s.entries > 0);
  if (panel.hidden) return;
  const list = $('site-recent');
  list.replaceChildren();
  try {
    const { rows } = await api('search', { site: id, limit: 3 });
    if (request === previewRequest && location.hash === '#site/' + id) {
      list.replaceChildren(...rows.map(row => renderLogRow(row, '')));
    }
  } catch (error) {
    if (request === previewRequest) {
      list.textContent = error.message;
      previewSignature = '';
    }
  }
}

function collectionStatusText(progress) {
  if (progress.running) return t('sources.collecting');
  if (progress.requested) return t('sources.requested');
  if (progress.error) return t('sources.partial_error');
  return t('sources.auto_active', { date: formatDate(progress.last_finished) });
}

function renderSources() {
  const sources = state.sources;
  $('source-count').textContent = sources.length;
  $('entry-count').textContent = sources
    .reduce((total, s) => total + s.entries, 0)
    .toLocaleString(getLocale());
  $('archive-size').textContent = formatSize(sources.reduce((total, s) => total + s.archive_bytes, 0));
  $('collection-status').textContent = collectionStatusText(state.collection);

  const signature = JSON.stringify([currentLanguage, state.sites, state.originals, sources]);
  if (signature === lastSignature) return;
  lastSignature = signature;

  const list = $('source-list');
  list.replaceChildren();
  const groups = new Map();
  for (const source of sources) {
    if (!groups.has(source.site)) groups.set(source.site, []);
    groups.get(source.site).push(source);
  }
  for (const site of orderedSites()) list.append(siteCard(site, groups.get(site.id) || []));
  if (groups.has('')) list.append(siteCard({ id: '~', name: t('common.unsorted_logs') }, groups.get('')));
}

function sourceOptionLabel(source) {
  return (source.label || source.source) + (source.detached ? t('site.history_suffix') : '');
}

// Riquadro in cima alla pagina: sorgenti ferme, in errore o con lacune recenti.
function renderProblems(problems) {
  const box = $('problems');
  if (problems.length === 0) {
    calmStatus(box);
    return;
  }
  box.className = 'problems bad';
  box.hidden = false;
  box.replaceChildren();
  box.append(element('strong', problems.length === 1 ? t('monitor.attention_one') : t('monitor.attention_many', { n: problems.length })));
  const list = element('ul');
  for (const problem of problems.slice(0, 5)) {
    const item = element('li', problem.text + ' ');
    const seen = element('button', t('monitor.mark_seen'), 'link-button');
    seen.title = t('tooltip.seen');
    seen.type = 'button';
    seen.addEventListener('click', () =>
      perform(seen, async () => {
        await api('alert-seen', { id: problem.id });
        await refresh();
      }),
    );
    item.append(seen);
    list.append(item);
  }
  box.append(list);
  const mail = emailWarning();
  if (mail) box.append(element('p', mail));
}

function orderedSites() {
  return Object.values(state.sites).sort((a, b) => {
    if ((a.id === 'server') !== (b.id === 'server')) return a.id === 'server' ? 1 : -1;
    return siteDisplayName(a).localeCompare(siteDisplayName(b));
  });
}

function siteInputValue(site) {
  const name = site.name;
  const conflicts = Object.hasOwn(state.sites, name) && name !== site.id;
  const repeated = Object.values(state.sites).some(other => other.id !== site.id && other.name === name);
  return conflicts || repeated || name.trim() !== name ? site.id : name;
}

function syncSourceSelect() {
  const select = $('search-source');
  const previous = select.value;
  const sites = orderedSites();
  if (state.sources.some(s => !s.site)) sites.push({ id: '~', name: t('common.unsorted_logs') });
  const site = $('search-site');
  const options = [...site.options].slice(1);
  if (site.options[0]) site.options[0].textContent = t('logs.all_groups');
  if (sites.length !== options.length || sites.some((s, i) => s.id !== options[i].value || siteDisplayName(s) !== options[i].text)) {
    const chosen = site.value;
    site.replaceChildren(new Option(t('logs.all_groups'), ''), ...sites.map(s => new Option(siteDisplayName(s), s.id)));
    if (sites.some(s => s.id === chosen)) site.value = chosen;
  }
  const sources = state.sources.filter(s => !site.value || s.site === (site.value === '~' ? '' : site.value));
  const wanted = JSON.stringify([t('logs.all_sources'), ...sources.map(s => [s.source, sourceOptionLabel(s)])]);
  const current = JSON.stringify([select.options[0]?.textContent || '', ...[...select.options].slice(1).map((o) => [o.value, o.textContent])]);
  if (wanted === current) return;

  select.replaceChildren(new Option(t('logs.all_sources'), ''));
  for (const source of sources) {
    select.add(new Option(sourceOptionLabel(source), source.source));
  }

  let chosen = previous;
  if (!chosen && location.hash.startsWith('#logs/')) {
    try {
      chosen = decodeURIComponent(location.hash.slice(6));
    } catch (_) {}
  }
  if (sources.some((s) => s.source === chosen)) select.value = chosen;
}

function refresh(afterMutation = false) {
  if (statusRequest) return afterMutation === true ? statusRequest.then(() => refresh()) : statusRequest;
  statusRequest = readStatus(afterMutation === 'poll').finally(() => { statusRequest = null; });
  return statusRequest;
}

async function readStatus(poll = false) {
  try {
    const generation = state.collection.generation;
    const next = await api('status', poll && generation !== undefined ? { generation } : {});
    if (next.unchanged) {
      state.collection = next.collection;
      if (next.live) state.live = next.live;
      renderLive();
      $('connection-status').textContent = t('sidebar.connected');
      $('footer-status').textContent = t('footer.running');
      if (view === 'sources') $('collection-status').textContent = collectionStatusText(next.collection);
      return;
    }
    state = next;
    $('version').textContent = t('sidebar.version', { version: state.version });
    $('data-dir').textContent = state.archive_directory;
    $('connection-status').textContent = t('sidebar.connected');
    $('footer-status').textContent = t('footer.running');
    syncSourceSelect();
    renderProblems(state.problems || []);
    renderLive();
    if (view === 'settings' && settingsSource) {
      const current = state.sources.find(s => s.source === settingsSource.source);
      if (current) {
        for (const key of ['enabled', 'detached', 'resume_at', 'deleted_originals', 'gaps']) settingsSource[key] = current[key];
        updateLifecycle(settingsSource);
      } else {
        route();
      }
    }
    if (view === 'sources') renderSources();
    if (view === 'site') renderSite(location.hash.split('/')[1]);
    if (view === 'logs') {
      renderLogStatus();
    }
  } catch (error) {
    $('connection-status').textContent = t('sidebar.disconnected');
    $('footer-status').textContent = error.message;
    if (view === 'sources' || view === 'logs') showNotice(error.message, true);
  }
}

// ---------- ricerca nei log ----------

function renderLogStatus() {
  const name = $('search-source').value;
  const source = state.sources.find((s) => s.source === name);
  const error = source ? sourceError(source) : state.collection.error;
  const status = $('log-source-status');
  status.className = 'inline-status' + (error ? ' error' : '');

  if (error) {
    status.textContent = t('logs.status_error', { error });
  } else if (state.collection.running) {
    status.textContent = t('logs.status_running');
  } else if (source && !source.last_collection) {
    status.textContent = t('logs.status_waiting');
  } else if (source && source.entries === 0) {
    status.textContent = t('logs.status_empty');
  } else {
    status.textContent = t('logs.status_default');
  }
}

const LEVEL_CHECKS = ['info', 'warning', 'error'];
function levelTag(level) {
  return LEVEL_CHECKS.includes(level) ? t('logs.tag_' + level) : t('logs.tag_info');
}

function chosenLevels() {
  const chosen = LEVEL_CHECKS.filter((name) => $('show-' + name).checked);
  return chosen.length === LEVEL_CHECKS.length ? [] : chosen;
}

for (const name of LEVEL_CHECKS) {
  $('show-' + name).addEventListener('change', () => {
    if (LEVEL_CHECKS.every((n) => !$('show-' + n).checked)) $('show-' + name).checked = true;
    search();
  });
}

function renderLogRow(row, query) {
  const line = element('div', undefined, 'log-row');
  const stamp = element('div', formatDate(row.timestamp), 'log-date');
  if (row.timestamp_origin !== 'event') {
    stamp.append(element('small', t('logs.read_time_note')));
  }
  const message = element('pre', undefined, 'log-text');
  highlight(message, row.message, query);
  const level = LEVEL_CHECKS.includes(row.level) ? row.level : 'info';
  line.classList.add('level-' + level);
  stamp.append(element('span', levelTag(level), 'log-level'));
  line.append(stamp, element('div', row.source, 'log-source'), message);
  return line;
}

function renderNoResults(list) {
  const hasSources = state.sources.length > 0;
  const box = element('div', undefined, 'logs-empty');
  box.append(
    element('h3', hasSources ? t('logs.empty_title') : t('logs.no_sources_title')),
    element('p', hasSources ? t('logs.empty_body') : t('logs.no_sources_body')),
  );
  if (!hasSources) box.append(link(t('logs.add_source_btn'), '#add', 'button primary admin-only'));
  list.append(box);
}

async function search(showErrors = true) {
  if (searching && !showErrors) return;
  searching = true;
  const sequence = ++searchSequence;
  const query = $('search-text').value;
  try {
    const { rows, ranking } = await api('search', {
      site: $('search-site').value, question: $('search-question').value,
      ...currentQuery(),
      from: $('search-from').value,
      to: $('search-to').value,
    });
    if (sequence !== searchSequence) return;

    $('result-count').textContent =
      rows.length === 0
        ? t('logs.no_results')
        : t(rows.length === 1 ? 'logs.count_one' : 'logs.count_many', { n: rows.length });
    const list = $('search-results');
    list.replaceChildren();
    if ($('search-question').value === '404') {
      $('result-count').textContent = t('logs.ip_count', { n: (ranking || []).length });
      for (const [ip, count] of ranking || []) list.append(element('p', t('logs.ip_404_row', { ip, count })));
    }
    if (rows.length === 0 && !ranking?.length) renderNoResults(list);
    for (const row of rows) list.append(renderLogRow(row, query));
    startLive();
  } catch (error) {
    if (sequence !== searchSequence) return;
    $('result-count').textContent = t('logs.search_failed');
    if (showErrors) showNotice(error.message, true);
    $('log-source-status').textContent = error.message;
    $('log-source-status').className = 'inline-status error';
  } finally {
    if (sequence === searchSequence) searching = false;
  }
}

// ---------- diretta ----------

const LIVE_BUFFER = 500;
let liveRun = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function liveWanted() {
  return !$('search-site').value && !$('search-question').value && view === 'logs' && $('live').checked && !$('search-to').value;
}

function stopLive() {
  liveRun++;
}

async function startLive() {
  const run = ++liveRun;
  if (!liveWanted()) return;
  const filters = currentQuery();
  let after = null;
  while (run === liveRun && liveWanted()) {
    try {
      const reply = await api('tail', { ...filters, after });
      if (run !== liveRun) return;
      if (after !== null) addLiveRows(reply.rows, filters.text);
      after = reply.after;
    } catch (_) {
      await sleep(3000);
    }
  }
}

function addLiveRows(rows, query) {
  if (rows.length === 0) return;
  const list = $('search-results');
  list.querySelector('.logs-empty')?.remove();
  for (const row of rows) list.prepend(renderLogRow(row, query));
  while (list.children.length > LIVE_BUFFER) list.lastChild.remove();
  $('result-count').textContent = t('logs.live_count', { n: list.children.length });
}

function currentQuery() {
  const status = $('search-status').value;
  return {
    source: $('search-source').value,
    text: $('search-text').value,
    ignore_case: $('search-ignore-case').checked,
    only: chosenLevels(),
    ip: $('search-ip').value.trim() || null,
    path: $('search-path').value.trim() || null,
    status: status ? Number(status) : null,
  };
}

function clearSearch() {
  if (location.hash.startsWith('#logs/')) history.replaceState(null, '', '#logs');
  $('search-site').value = ''; $('search-question').value = ''; $('live').disabled = false;
  syncSourceSelect();
  $('search-source').value = '';
  for (const id of ['search-ip', 'search-path', 'search-status']) $(id).value = '';
  for (const name of LEVEL_CHECKS) $('show-' + name).checked = true;
  $('search-text').value = '';
  $('search-from').value = '';
  $('search-to').value = '';
  search();
}

// ---------- suggerimenti sui dati personali ----------

function adviceStateBadge(stateName) {
  if (stateName === 'done') return [t('advice.state.done'), ''];
  if (stateName === 'declined') return [t('advice.state.declined'), 'waiting'];
  if (stateName === 'later') return [t('advice.state.later'), 'waiting'];
  return null;
}
const adviceCache = new Map();
let adviceWatch = 0;
let adviceSite = null;

function adviceItem(item, name, compact, reload) {
  const box = element('article', undefined, 'advice-item' + (item.important ? ' important' : ''));
  box.dataset.state = item.state;
  const head = element('div', undefined, 'advice-head');
  head.append(element('h4', item.title));
  const label = adviceStateBadge(item.state);
  if (label) head.append(element('span', label[0], 'badge ' + label[1]));
  else if (item.important) head.append(element('span', t('advice.important'), 'badge error'));
  box.append(head);

  const closed = item.state === 'done' || item.state === 'declined';
  if (closed && item.state === 'done' && item.done_text) {
    box.append(element('p', item.done_text, 'muted'));
  }
  const body = closed ? element('details') : box;
  if (closed) {
    body.append(element('summary', t('advice.why_summary')));
    box.append(body);
  }
  body.append(
    element('p', item.why),
    element('p', item.proposal),
    element('p', item.verify, 'advice-verify'),
  );
  if (item.refs.length) {
    const refs = element('p', t('advice.refs'), 'advice-refs');
    item.refs.forEach((r, i) => {
      const a = element('a', r.law + ', ' + r.text);
      a.href = r.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if (i) refs.append(' · ');
      refs.append(a);
    });
    body.append(refs);
  }

  const actions = element('div', undefined, 'row advice-actions');
  const choose = (labelText, choice, primary = false) => {
    const b = element('button', labelText, primary ? 'primary' : '');
    b.type = 'button';
    b.title = labelText;
    b.addEventListener('click', () =>
      perform(b, async () => {
        await api('advice-choice', { name, id: item.id, choice });
        await reload();
      }),
    );
    return b;
  };
  if (closed || item.state === 'later') {
    if (!compact) actions.append(choose(t('advice.reopen'), 'reopen'));
  } else {
    if (item.action === 'mask_ips' || item.action === 'retention') {
      const b = element('button', item.action_label, 'primary');
      b.title = item.description || item.action_label;
      b.type = 'button';
      b.addEventListener('click', () =>
        perform(b, async () => {
          if (item.action === 'mask_ips' && !confirm(t('advice.mask_confirm'))) {
            return;
          }
          const result = await api('advice-apply', { name, id: item.id });
          showNotice(result.message);
          await refresh();
          await reload();
        }),
      );
      actions.append(b);
    } else if (item.action === 'open_privacy') {
      actions.append(link(item.action_label, '#privacy', 'button primary'));
    }
    actions.append(
      choose(t('advice.done_btn'), 'done'),
      choose(t('advice.later_btn'), 'later'),
      choose(t('advice.declined_btn'), 'declined'),
    );
  }
  if (actions.children.length) box.append(actions);
  return box;
}

function renderAdvice(box, report, name, compact, reload) {
  box.replaceChildren();
  const items = compact ? report.items.filter((i) => i.state === 'open') : report.items;
  if (compact && items.length === 0) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const head = element('div', undefined, 'section-heading');
  head.append(element('h3', compact ? t('advice.compact_title', { name }) : t('advice.full_title')));
  if (compact) {
    const close = element('button', t('common.close'));
    close.title = t('tooltip.cancel');
    close.type = 'button';
    close.addEventListener('click', () => (box.hidden = true));
    head.append(close);
  }
  box.append(head);
  if (!report.findings) {
    box.append(element('p', t('advice.waiting'), 'muted'));
    return;
  }
  if (report.items.length === 0) {
    const n = report.findings.lines_read;
    box.append(element('p', t(n === 1 ? 'advice.none_one' : 'advice.none_many', { n }), 'muted'));
    return;
  }
  const n = report.findings.lines_read;
  box.append(element('p', t(n === 1 ? 'advice.intro_one' : 'advice.intro_many', { n }), 'muted'));
  const list = element('div', undefined, 'advice-list');
  for (const item of items) list.append(adviceItem(item, name, compact, reload));
  box.append(list);
  const foot = element('div', undefined, 'advice-foot');
  foot.append(element('p', report.disclaimer));
  if (report.unverified) foot.append(element('p', report.unverified, 'advice-unverified'));
  foot.append(element('p', t('advice.revised', { date: report.revised })));
  box.append(foot);
}

async function loadAdvice(name, box, compact) {
  const reload = () => loadAdvice(name, box, compact);
  try {
    const report = await api('advice', { name, language: currentLanguage });
    rememberAdvice(name, report);
    renderAdvice(box, report, name, compact, reload);
    return report;
  } catch (error) {
    box.hidden = true;
    return null;
  }
}

async function watchNewSource(name, site) {
  const run = ++adviceWatch;
  adviceSite = site;
  const panel = $('advice-panel');
  panel.hidden = true;
  for (let i = 0; i < 40 && run === adviceWatch; i++) {
    await sleep(3000);
    if (run !== adviceWatch || location.hash !== '#site/' + site) return;
    const report = await loadAdvice(name, panel, true);
    if (location.hash !== '#site/' + site) panel.hidden = true;
    if (!report || report.findings) return;
    panel.hidden = true;
  }
}

function rememberAdvice(name, report) {
  const items = report.items.filter(item => item.state === 'open');
  const titles = items.map(item => item.title);
  adviceCache.set(name, { at: Date.now(), lang: currentLanguage, titles });
  return titles;
}

const pendingAdvice = new Map();
function adviceNote(source) {
  const note = element('p', undefined, 'advice-note admin-only');
  const show = titles => {
    note.hidden = !titles.length;
    if (!titles.length) return;
    const text = titles[0] + (titles.length > 1 ? ' · +' + (titles.length - 1) : '');
    const action = link(text, '#settings/' + source.source, 'text-link');
    action.title = sourceOptionLabel(source) + ' · ' + titles.join(' · ');
    note.replaceChildren(action);
  };
  const name = source.source;
  const cached = adviceCache.get(name);
  show(cached?.lang === currentLanguage ? cached.titles : []);
  if (cached && cached.lang === currentLanguage && Date.now() - cached.at <= 60000) return note;
  const reqKey = currentLanguage + ':' + name;
  if (!pendingAdvice.has(reqKey)) {
    const request = api('advice', { name, language: currentLanguage })
      .then(report => rememberAdvice(name, report))
      .catch(() => {
        const titles = cached?.lang === currentLanguage ? cached.titles : [];
        adviceCache.set(name, { at: Date.now(), lang: currentLanguage, titles });
        return titles;
      })
      .finally(() => pendingAdvice.delete(reqKey));
    pendingAdvice.set(reqKey, request);
  }
  pendingAdvice.get(reqKey).then(show);
  return note;
}

// ---------- statistiche ----------

let statsSource = '';

function statsTable(title, rows, bar = false) {
  const box = element('div', undefined, 'stats-box');
  box.append(element('h3', title));
  if (rows.length === 0) {
    box.append(element('p', t('stats.no_data'), 'muted'));
    return box;
  }
  const max = Math.max(...rows.map((r) => r[1]));
  const table = element('table');
  for (const [label, value, extra] of rows) {
    const tr = element('tr');
    const name = element('td', String(label));
    const cell = element('td', extra === undefined ? value.toLocaleString(getLocale()) : extra);
    if (bar) {
      const fill = element('span', undefined, 'stats-bar');
      fill.style.width = Math.max(2, (value / max) * 100) + '%';
      name.append(fill);
    }
    tr.append(name, cell);
    table.append(tr);
  }
  box.append(table);
  return box;
}

async function loadStats() {
  const source = state.sources.find((s) => s.source === statsSource);
  $('stats-title').textContent = t('stats.title_for', { name: source ? source.label || source.source : statsSource });
  $('stats-body').replaceChildren(element('p', t('stats.computing'), 'muted'));
  try {
    const stats = await api('stats', { source: statsSource, days: Number($('stats-days').value) });
    $('stats-summary').textContent =
      t('stats.summary', { requests: stats.requests.toLocaleString(getLocale()) }) +
      (stats.approximate ? t('stats.approx') : '') +
      (stats.other_lines ? t('stats.other_lines', { n: stats.other_lines.toLocaleString(getLocale()) }) : '');
    const body = $('stats-body');
    body.replaceChildren(
      statsTable(t('stats.per_day'), stats.per_day, true),
      statsTable(t('stats.top_paths'), stats.top_paths, true),
      statsTable(t('stats.statuses'), stats.statuses, true),
      statsTable(t('stats.top_ips'), stats.top_ips, true),
    );
    if (stats.slowest.length) {
      const rows = stats.slowest.map(([path, ms, count]) => [path, count, ms.toFixed(2) + ' ms']);
      body.append(statsTable(t('stats.slowest'), rows));
    }
    if (stats.requests === 0) {
      body.replaceChildren(element('p', t('stats.none'), 'muted'));
    }
  } catch (error) {
    $('stats-body').replaceChildren(element('div', error.message, 'card-error'));
  }
}

$('stats-days').addEventListener('change', loadStats);

// ---------- dati personali: cancellare, esportare, registro ----------

let lastFound = null;

function privacyRequest() {
  return {
    source: $('privacy-source').value,
    ip: $('privacy-ip').value.trim() || null,
    text: $('privacy-text').value.trim(),
    originals: $('privacy-originals').checked,
  };
}

function prepareProtection() {
  const select = $('privacy-source');
  const wanted = select.value;
  select.replaceChildren(new Option(t('common.all'), ''));
  for (const s of state.sources) select.add(new Option(s.label || s.source, s.source));
  select.value = wanted;
  loadAudit();
}

function fileStatusLabel(status) {
  const key = 'privacy.file.' + status;
  return Object.hasOwn(currentCatalog, key) ? t(key) : status;
}

function renderFound(found, done) {
  const box = $('privacy-result');
  box.replaceChildren();
  const total = (found.counts || []).reduce((n, c) => n + c.rows, 0);
  box.append(element('h3', done ? t('privacy.erased_count', { n: found.rows }) : t('privacy.found_count', { n: total })));
  if (!done) {
    const list = element('ul');
    for (const c of found.counts) list.append(element('li', c.source + ': ' + t('site.lines_count', { n: c.rows })));
    box.append(list);
  }
  for (const group of found.originals || []) {
    for (const file of group.files.filter((f) => f.status !== 'nothing')) {
      let text = group.source + ' · ' + file.file.split('/').pop() + ': ' + fileStatusLabel(file.status);
      if (file.matched) text += ' (' + t('site.lines_count', { n: file.matched }) + ')';
      if (file.note) text += ' — ' + file.note;
      box.append(element('p', text, file.status === 'skipped' ? 'muted' : ''));
    }
  }
  if (done && found.resealed_days) {
    box.append(element('p', t('privacy.resealed', { n: found.resealed_days }), 'card-info'));
  }
  box.hidden = false;
  $('privacy-erase').hidden = done || total === 0 && !(found.originals || []).some((g) => g.files.some((f) => f.status === 'would_rewrite'));
}

$('privacy-form').addEventListener('submit', (event) => {
  event.preventDefault();
  perform(event.submitter, async () => {
    const request = privacyRequest();
    if (!request.ip && !request.text) throw new Error(t('privacy.need_query'));
    lastFound = await api('erase-preview', request);
    renderFound(lastFound, false);
  });
});

$('privacy-export').addEventListener('click', () =>
  perform($('privacy-export'), async () => {
    const request = privacyRequest();
    if (!request.ip && !request.text) throw new Error(t('privacy.need_query'));
    const { rows, text } = await api('export', request);
    if (rows === 0) {
      showNotice(t('privacy.nothing_to_export'));
      return;
    }
    const link = element('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    link.download = 'personal-data.txt';
    link.click();
    URL.revokeObjectURL(link.href);
    showNotice(t('privacy.exported', { n: rows }));
  }),
);

$('privacy-erase-button').addEventListener('click', () =>
  perform($('privacy-erase-button'), async () => {
    const request = { ...privacyRequest(), reason: $('privacy-reason').value.trim() };
    if (!request.reason) throw new Error(t('privacy.need_reason'));
    const question = request.originals ? t('privacy.confirm_erase_originals') : t('privacy.confirm_erase');
    if (!confirm(question)) return;
    const done = await api('erase', request);
    renderFound(done, true);
    $('privacy-reason').value = '';
    await refresh();
    loadAudit();
  }),
);

async function loadAudit() {
  const list = $('audit-list');
  try {
    const { entries } = await api('audit');
    list.replaceChildren();
    if (entries.length === 0) {
      list.append(element('p', t('privacy.audit_empty'), 'muted'));
      return;
    }
    const table = element('table', undefined, 'audit-table');
    for (const e of entries.slice(0, 100)) {
      const row = element('tr');
      row.append(
        element('td', formatDate(e.at)),
        element('td', e.user),
        element('td', e.action),
        element('td', e.detail),
      );
      table.append(row);
    }
    list.append(table);
  } catch (error) {
    list.replaceChildren(element('div', error.message, 'card-error'));
  }
}

$('audit-reload').addEventListener('click', () => perform($('audit-reload'), loadAudit));

// ---------- sistema: aggiornamenti e impostazioni ----------

async function showUpdateStatus() {
  try {
    const { status, version } = await api('update-status');
    $('update-status').textContent = t('system.updates_installed', { version, status });
  } catch (error) {
    $('update-status').textContent = error.message;
  }
}

$('update-check').addEventListener('click', () =>
  perform($('update-check'), async () => {
    const { installed, latest, newer, url, installer_configured } = await api('update-check');
    $('update-status').textContent = newer
      ? t('system.updates_available', { latest, installed })
      : t('system.updates_latest', { installed });
    $('update-install').hidden = !newer || !installer_configured;
    $('update-download').href = url;
    $('update-download').hidden = !newer;
  }),
);

$('update-install').addEventListener('click', () =>
  perform($('update-install'), async () => {
    if (!confirm(t('system.updates_confirm'))) return;
    await api('update-install');
    for (let i = 0; i < 120; i++) {
      await sleep(2000);
      try {
        const { status, version } = await api('update-status');
        $('update-status').textContent = status;
        if (/non riuscito|failed/i.test(status)) return;
        if (version !== state.version) {
          location.reload();
          return;
        }
      } catch (_) {
        $('update-status').textContent = t('system.updates_restarting');
      }
    }
  }),
);

$('config-export').addEventListener('click', () =>
  perform($('config-export'), async () => {
    const config = await api('config-export');
    const file = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const link = element('a');
    link.href = URL.createObjectURL(file);
    link.download = 'loglem-settings.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }),
);

$('config-file').addEventListener('change', async () => {
  const file = $('config-file').files[0];
  $('config-file').value = '';
  if (!file) return;
  try {
    const config = JSON.parse(await file.text());
    const count = (config.sources || []).length;
    if (!confirm(t('system.config_confirm_import', { n: count }))) return;
    const { message } = await api('config-import', { config });
    await refresh();
    showNotice(message);
  } catch (error) {
    showNotice(error instanceof SyntaxError ? t('system.config_invalid_json') : error.message, true);
  }
});

// ---------- problemi (diagnostica) ----------

async function loadDiagnostics() {
  try {
    const data = await api('diagnostics');
    $('diagnostic-path').textContent = t('diagnostics.path', { path: data.path });
    const list = $('diagnostic-list');
    list.replaceChildren();
    if (data.events.length === 0) {
      list.append(element('div', t('diagnostics.empty'), 'empty-state'));
      return;
    }
    for (const event of data.events) {
      const details = element('details', undefined, 'diagnostic');
      const summary = element('summary');
      const where =
        event.component + ' / ' + event.operation + (event.source ? t('diagnostics.source', { name: event.source }) : '');
      summary.append(
        element('strong', event.message),
        element('small', formatDate(event.timestamp) + ' · ' + where),
      );
      details.append(summary, element('pre', JSON.stringify(event, null, 2)));
      list.append(details);
    }
  } catch (error) {
    showNotice(error.message, true);
  }
}

// ---------- navigazione ----------

function route() {
  const [requested, id = '', scope] = location.hash.slice(1).split('/');
  view = Object.hasOwn(PAGE_KEYS, requested) ? requested : 'sources';

  for (const section of document.querySelectorAll('[data-view]')) {
    section.hidden = section.dataset.view !== view;
  }
  const activeNav = ['settings', 'site', 'new-site'].includes(view) ? 'sources' : view;
  for (const item of document.querySelectorAll('[data-nav]')) {
    if (item.dataset.nav === activeNav) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }

  const [title, subtitle] = pageInfo(view);
  $('page-title').textContent = title;
  $('page-subtitle').textContent = subtitle;
  $('breadcrumb').textContent = title.toUpperCase();
  $('header-add').hidden = view !== 'sources';
  document.title = 'Loglem · ' + title;
  hideNotice();
  stopLive();

  if (view === 'logs') {
    const siteSearch = id === 'site' && scope;
    if (siteSearch && ![...$('search-site').options].some(o => o.value === scope)) {
      $('search-results').replaceChildren();
      $('result-count').textContent = t('site.not_found');
      return;
    }
    if (id) {
      $('search-site').value = siteSearch ? scope : '';
      $('search-question').value = '';
      $('live').disabled = !!siteSearch;
      if (siteSearch) $('live').checked = false;
      syncSourceSelect();
    }
    try {
      $('search-source').value = id && !siteSearch ? decodeURIComponent(id) : '';
    } catch (_) {
      $('search-source').value = '';
    }
    renderLogStatus();
    search();
  } else if (view === 'sources') {
    lastSignature = '';
    renderSources();
  } else if (view === 'site') {
    copyScope = '';
    if (adviceSite !== id) $('advice-panel').hidden = true;
    detailSignature = '';
    previewSignature = '';
    renderSite(id);
  } else if (view === 'new-site') {
    $('new-site-form').reset();
    $('new-site-name').focus();
  } else if (view === 'add') {
    if (id && !Object.hasOwn(state.sites, id)) {
      location.hash = '#sources';
      return;
    }
    if (id) $('page-title').textContent = t('add.title_for_site', { name: siteDisplayName(state.sites[id]) });
    openAdd(id);
  } else if (view === 'settings') {
    try {
      settingsSource = state.sources.find((s) => s.source === decodeURIComponent(id));
    } catch (_) {
      settingsSource = null;
    }
    $('retention-form').hidden = !settingsSource;
    $('settings-title').textContent = settingsSource
      ? settingsSource.label || settingsSource.source
      : t('settings.not_found');
    $('settings-back').href = settingsSource ? '#site/' + (settingsSource.site || '~') : '#sources';
    $('settings-back').textContent = settingsSource
      ? '← ' + (state.sites[settingsSource.site] ? siteDisplayName(state.sites[settingsSource.site]) : t('common.unsorted_logs'))
      : t('site.back');
    if (settingsSource) populateSettings();
  } else if (view === 'rules' || view === 'system') {
    loadRulesPage().catch(e => showNotice(e.message, true));
    if (view === 'system') {
      showUpdateStatus();
      loadSystemPanels();
    }
  } else if (view === 'diagnostics') {
    loadDiagnostics();
  } else if (view === 'privacy') {
    prepareProtection();
  } else if (view === 'stats') {
    statsSource = decodeURIComponent(id);
    loadStats();
  }
  window.scrollTo(0, 0);
}

// ---------- eventi ----------

$('new-site-form').addEventListener('submit', event => {
  event.preventDefault();
  perform(event.submitter, async () => {
    const { site } = await api('site-add', { name: $('new-site-name').value.trim() });
    await refresh(true);
    location.hash = '#site/' + site;
  });
});

$('collect').addEventListener('click', () =>
  perform($('collect'), async () => {
    const data = await api('collect');
    showNotice(data.message);
    await refresh();
  }),
);

$('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  hideNotice();
  perform(event.submitter, () => search());
});

$('clear-search').addEventListener('click', clearSearch);
$('search-source').addEventListener('change', () => {
  renderLogStatus();
  search();
});
$('live').addEventListener('change', () => {
  if ($('live').checked) search();
  else stopLive();
});

// ---------- impostazioni della sorgente ----------

const PERIOD_MAX = { days: 36500, months: 1200, years: 100 };

function sourcePeriod(source) {
  return source.retention;
}

function periodText(period) {
  const single = period.amount === 1;
  const key = period.unit === 'days'
    ? (single ? 'common.day_one' : 'common.day_many')
    : period.unit === 'months'
      ? (single ? 'common.month_one' : 'common.month_many')
      : (single ? 'common.year_one' : 'common.year_many');
  return period.amount + ' ' + t(key);
}

function readPeriod(amountId, unitId) {
  const amount = Number($(amountId).value);
  const unit = $(unitId).value;
  if (!Number.isInteger(amount) || amount < 1 || amount > PERIOD_MAX[unit]) {
    throw new Error(t('settings.retention_invalid'));
  }
  return { amount, unit };
}

function requiredFolder(id) {
  const folder = $(id).value.trim();
  if (!folder) {
    throw new Error(t('settings.storage_required'));
  }
  return folder;
}

function updateStorage(prefix) {
  $(prefix + '-custom-storage').hidden = $(prefix + '-storage').value !== 'custom';
}

function populateSettings() {
  const s = settingsSource;
  const period = sourcePeriod(s);
  const groupName = state.sites[s.site] ? siteDisplayName(state.sites[s.site]) : t('common.unsorted_logs');
  $('settings-owner').replaceChildren(document.createTextNode(t('settings.group', { name: groupName })), assignLogButton(s));
  const isPodman = s.input.kind === 'podman';
  const hasFiles = s.input.kind === 'file' || s.input.kind === 'folder';

  $('settings-origin-panel').hidden = hasFiles;
  if (!hasFiles) $('settings-original-retention').replaceChildren(originalRetentionNote(s.input, s));
  $('settings-label').value = s.label || s.source;
  $('settings-kind').value = s.log_kind || 'application';
  $('retention-days').disabled = $('retention-unit').disabled = !!s.class;
  $('retention-class-note').textContent = s.class ? t('settings.retention_class_note', { name: s.class }) : '';
  $('retention-days').value = period.amount;
  $('retention-unit').value = period.unit;

  $('settings-storage').value = s.archive_dir ? 'custom' : 'default';
  $('settings-archive-dir').value = s.archive_dir || '';
  $('settings-default-path').textContent = state.archive_directory + '/archives/' + s.source + '.db';
  updateStorage('settings');

  $('file-source-settings').hidden = !hasFiles;
  $('podman-reconnect').hidden = !isPodman;
  showContainerAdvice(s);
  $('settings-source-path').value = s.input.path || '';
  $('cleanup-panel').hidden = !hasFiles;
  $('rotated-settings').hidden = $('rotated-choice').hidden = s.input.kind !== 'file';
  $('legacy-choice').hidden = !(s.remove_rotated && s.completed_dir);
  $('rotated-pattern').value = s.input.rotated_pattern || '';
  $('rotated-pattern').dataset.edited = '';
  const mode = s.completed_dir ? (s.remove_rotated ? 'both' : 'handoff') : (s.remove_rotated ? 'rotated' : 'keep');
  document.querySelector('input[name=cleanup-mode][value=' + mode + ']').checked = true;
  $('completed-dir').value = s.completed_dir || '';
  $('handoff-confirmed').checked = false;
  $('cleanup-settings').hidden = !s.completed_dir;
  if (hasFiles) refreshCleanup();

  updateLifecycle(s);
  $('replacement-container').replaceChildren(new Option(t('settings.podman_load_first'), ''));
  $('reconnect-connection').value = '';
  loadAdvice(s.source, $('settings-advice'), false);
}

function updateLifecycle(s) {
  $('lifecycle-status').textContent = t('settings.lifecycle_status', { status: sourceBadge(s)[0] });
  const paused = !s.enabled || s.detached;
  $('pause-source').textContent = paused ? t('settings.resume_btn') : t('settings.pause_btn');
  $('detach-source').disabled = s.detached;
  $('remove-source').disabled = !paused;
  $('last-copy').hidden = !s.deleted_originals;
  $('settings-gaps').replaceChildren(...s.gaps.slice(0, 3).map(g =>
    element('p', t('settings.gap_line', { from: formatDate(g.from), to: formatDate(g.to), reason: g.reason }), 'card-warning')));
}

async function showContainerAdvice(source) {
  const box = $('container-log-box');
  const runtime = source.input.kind;
  box.hidden = true;
  if (runtime !== 'podman' && runtime !== 'docker') return;
  try {
    const connection = source.input.connection || source.input.context || null;
    const logs = await api('container-logs', { runtime, connection, container: source.input.container });
    $('container-log-advice').textContent = t('settings.runtime_driver', { driver: logs.driver, advice: logs.advice });
    box.hidden = false;
  } catch (_) {}
}

function settingsChange() {
  const s = settingsSource;
  const customStorage = $('settings-storage').value === 'custom';
  const change = {
    name: s.source,
    label: $('settings-label').value.trim(),
    retention: readPeriod('retention-days', 'retention-unit'),
    log_kind: $('settings-kind').value,
    archive_dir: customStorage ? requiredFolder('settings-archive-dir') : '',
  };
  if (s.input.kind !== 'file' && s.input.kind !== 'folder') return change;

  const path = $('settings-source-path').value.trim();
  if (path && path !== s.input.path) change.path = path;
  if (s.input.kind === 'file') {
    const pattern = $('rotated-pattern').value.trim();
    if (cleanRotated() && !pattern) {
      throw new Error(t('settings.rotated_pattern_required'));
    }
    const usePattern = s.input.rotated_pattern || cleanRotated() || $('rotated-pattern').dataset.edited;
    if (usePattern && pattern !== (s.input.rotated_pattern || '')) change.rotated_pattern = pattern;
    change.remove_rotated = cleanRotated() && pattern !== '';
  }
  const handoff = cleanFolder();
  change.completed_dir = handoff ? requiredFolder('completed-dir') : '';
  change.handoff_confirmed = $('handoff-confirmed').checked;
  return change;
}

$('retention-form').addEventListener('submit', (event) => {
  event.preventDefault();
  perform(event.submitter, async () => {
    if (!settingsSource) return;
    const change = settingsChange();
    const before = sourcePeriod(settingsSource);
    const changed =
      change.retention.amount !== before.amount || change.retention.unit !== before.unit;
    const question = t('settings.retention_confirm', { period: periodText(change.retention) });
    if (changed && !confirm(question)) return;
    const warning = cleanupTurnedOn(change);
    if (warning && !confirm(warning)) return;
    await api('source-settings', change);
    await refresh(true);
    goToSources(t('common.settings_saved'));
  });
});

$('settings-storage').addEventListener('change', () => updateStorage('settings'));
const cleanupMode = () => document.querySelector('input[name=cleanup-mode]:checked')?.value;
const cleanRotated = () => ['rotated', 'both'].includes(cleanupMode());
const cleanFolder = () => ['handoff', 'both'].includes(cleanupMode());
let cleanupTimer;
for (const option of document.querySelectorAll('input[name=cleanup-mode]')) {
  option.onchange = () => {
    $('cleanup-settings').hidden = !cleanFolder();
    refreshCleanup();
  };
}
$('rotated-pattern').oninput = () => {
  $('rotated-pattern').dataset.edited = 'yes';
  clearTimeout(cleanupTimer);
  cleanupTimer = setTimeout(refreshCleanup, 250);
};
$('use-suggested-pattern').onclick = () => {
  $('rotated-pattern').value = $('use-suggested-pattern').dataset.pattern;
  $('rotated-pattern').oninput();
};
for (const id of ['completed-dir', 'retention-days', 'retention-unit']) $(id).addEventListener('input', updateCleanupWarning);
function cleanupWarningText(rotated, handoff) {
  const parts = [];
  if (rotated) parts.push(t('settings.cleanup_warn_rotated', { file: ($('settings-source-path').value || settingsSource.input.path).split('/').pop() }));
  const folder = $('completed-dir').value.trim();
  if (handoff && !folder) return t('settings.cleanup_choose_folder');
  if (handoff) parts.push(t('settings.cleanup_warn_handoff', { folder }));
  const period = { amount: Number($('retention-days').value), unit: $('retention-unit').value };
  return t('settings.cleanup_warn_body', {
    parts: parts.join(t('settings.cleanup_warn_and')),
    expiry: period.amount > 0 ? t('settings.cleanup_warn_expiry', { period: periodText(period) }) : '',
  });
}
function cleanupTurnedOn(change) {
  const rotated = change.remove_rotated && (!settingsSource.remove_rotated || change.rotated_pattern !== undefined || change.path);
  const handoff = change.completed_dir && change.completed_dir !== settingsSource.completed_dir;
  return rotated || handoff ? cleanupWarningText(rotated, handoff) : '';
}
function updateCleanupWarning() {
  const warning = $('cleanup-warning');
  warning.hidden = !(cleanRotated() || cleanFolder());
  if (!warning.hidden) warning.textContent = cleanupWarningText(cleanRotated(), cleanFolder());
}
let cleanupRequest = 0;
async function refreshCleanup() {
  const s = settingsSource;
  if (!s || !['file', 'folder'].includes(s.input.kind)) return;
  const request = ++cleanupRequest;
  updateCleanupWarning();
  const field = $('rotated-pattern');
  const body = { name: s.source, rotated: cleanRotated(), handoff: cleanFolder() };
  if (s.input.kind === 'file' && (field.value || field.dataset.edited)) body.pattern = field.value.trim();
  try {
    const r = await api('cleanup', body);
    if (s !== settingsSource || request !== cleanupRequest) return;
    const other = ['logrotate', 'program'].includes(r.system.kind);
    $('cleanup-headline').textContent =
      (s.remove_rotated || s.completed_dir ? t('settings.cleanup_headline_del') : t('settings.cleanup_headline_keep')) +
      (other ? t('settings.cleanup_program', { text: r.system.text }) : t('settings.cleanup_unknown'));
    $('cleanup-notes').replaceChildren(...r.notes.filter(n => n.level === 'warn').map(n => element('li', n.text, 'cleanup-warn')));
    if (s.input.kind !== 'file') return;
    if (!field.value && !field.dataset.edited) {
      field.value = r.suggested_pattern || s.input.path.split('/').pop() + '.*';
      return refreshCleanup();
    }
    const button = $('use-suggested-pattern');
    button.hidden = !r.suggested_pattern || r.suggested_pattern === field.value;
    button.dataset.pattern = r.suggested_pattern || '';
    button.textContent = t('settings.cleanup_use_pattern', { pattern: r.suggested_pattern });
    $('matched-files').textContent = r.matching_files === null ? t('settings.cleanup_unreadable') :
      r.matching_files.length ? t('settings.cleanup_matched', { list: r.matching_files.join(', ') }) : t('settings.cleanup_none');
  } catch (error) {
    if (s === settingsSource && request === cleanupRequest) $('matched-files').textContent = error.message;
  }
}
$('pause-source').onclick = () => perform($('pause-source'), async () => {
  const s = settingsSource;
  if (s.enabled && !s.detached) {
    $('schedule-pause').dataset.source = s.source;
    $('pause-duration').value = '60';
    $('pause-policy').textContent = t('dialog.pause.unknown');
    $('pause-dialog').showModal();
    if (['folder', 'file'].includes(s.input.kind)) {
      const r = await api('cleanup', { name: s.source });
      if (s === settingsSource && r.system.days) $('pause-policy').textContent = t('dialog.pause.estimated', { days: r.system.days });
    } else {
      const policy = await api('original-retention', { name: s.source });
      if (s === settingsSource) $('pause-policy').textContent = policy;
    }
    return;
  }
  await api('source-settings', { name: s.source, enabled: true });
  await refresh();
  location.hash = '#sources';
});
$('schedule-pause').onsubmit = event => {
  event.preventDefault();
  perform(event.submitter, async () => {
    const minutes = Number($('pause-duration').value);
    await api('source-settings', { name: $('schedule-pause').dataset.source, enabled: false, pause_minutes: minutes || null });
    $('pause-dialog').close();
    await refresh();
    location.hash = '#sources';
  });
};

$('detach-source').addEventListener('click', () =>
  perform($('detach-source'), async () => {
    if (!confirm(t('settings.detach_confirm'))) return;
    await api('source-settings', { name: settingsSource.source, detached: true });
    await refresh();
    location.hash = '#sources';
  }),
);

$('remove-source').onclick = () => {
  $('remove-summary').textContent = t('dialog.remove.summary', { name: settingsSource.label });
  $('last-copy').hidden = !settingsSource.deleted_originals;
  $('remove-dialog').showModal();
};
for (const id of ['remove-backup', 'remove-direct']) $(id).onclick = () => perform($(id), async () => {
  const backup = id === 'remove-backup';
  if (!backup && !confirm(t('dialog.remove.confirm_direct'))) return;
  const dialog = $('remove-dialog');
  const controls = [...dialog.querySelectorAll('button')];
  controls.forEach(b => b.disabled = true);
  try {
    const result = await api('source-remove', { name: settingsSource.source, backup });
    dialog.close();
    await refresh(true);
    goToSources(result.backup ? t('dialog.remove.done_backup', { path: result.backup }) : result.message);
  } finally {
    controls.forEach(b => b.disabled = sessionLocked);
  }
});

$('load-replacements').addEventListener('click', () =>
  perform($('load-replacements'), async () => {
    const connection =
      $('reconnect-connection').value.trim() || settingsSource.input.connection || null;
    const data = await api('podman', { connection });
    const select = $('replacement-container');
    select.replaceChildren(new Option(t('settings.podman_pick'), ''));
    for (const c of data.containers) {
      select.add(new Option(c.name + ' · ' + c.id.slice(0, 12), c.id));
    }
  }),
);

$('reconnect-source').addEventListener('click', () =>
  perform($('reconnect-source'), async () => {
    const container = $('replacement-container').value;
    if (!container) throw new Error(t('settings.podman_pick_error'));
    await api('source-settings', {
      name: settingsSource.source,
      container,
      connection: $('reconnect-connection').value.trim(),
      enabled: true,
    });
    await refresh();
    location.hash = '#logs/' + encodeURIComponent(settingsSource.source);
  }),
);

// ---------- finestra «scegli una cartella» ----------

let storageTarget = null;
let storageFolder = null;

async function browseStorage(path = '') {
  try {
    storageFolder = await api('folders', { path });
    $('storage-browser-path').value = storageFolder.path;
    $('storage-browser-error').textContent = '';
    $('storage-browser-parent').disabled = !storageFolder.parent;
    const items = $('storage-browser-items');
    items.replaceChildren();
    for (const subfolder of storageFolder.folders) {
      const button = element('button', '▱ ' + subfolder.split('/').pop());
      button.type = 'button';
      button.title = t('tooltip.browse') + ' ' + subfolder;
      button.addEventListener('click', () => browseStorage(subfolder));
      items.append(button);
    }
  } catch (error) {
    $('storage-browser-error').textContent = error.message;
  } finally {
    $('storage-browser-use').disabled = !storageFolder;
  }
}

for (const button of document.querySelectorAll('[data-storage-for]')) {
  button.addEventListener('click', () => {
    storageTarget = button.dataset.storageFor;
    storageFolder = null;
    $('storage-dialog').showModal();
    browseStorage($(storageTarget).value || '');
  });
}

$('storage-browser-open').addEventListener('click', () =>
  browseStorage($('storage-browser-path').value),
);
$('storage-browser-parent').addEventListener('click', () => browseStorage(storageFolder.parent));
$('storage-browser-use').addEventListener('click', () => {
  if (!storageFolder) return;
  $(storageTarget).value = storageFolder.path;
  $('storage-dialog').close();
});
$('storage-browser-cancel').addEventListener('click', () => $('storage-dialog').close());

$('reload-diagnostics').addEventListener('click', () =>
  perform($('reload-diagnostics'), loadDiagnostics),
);

window.addEventListener('hashchange', route);

function renderUserBox(me) {
  if (!me || !me.login) return;
  $('user-name').textContent = me.user + (me.role === 'reader' ? ' · ' + t('common.read_only') : '');
  $('user-box').hidden = false;
}

async function loadUser() {
  const me = await api('me');
  currentUserInfo = me;
  if (me.role === 'reader') document.body.classList.add('reader');
  renderUserBox(me);
  return me;
}

$('logout').addEventListener('click', async () => {
  await api('logout').catch(() => {});
  location.reload();
});

window.addEventListener('loglem:language-changed', () => {
  adviceCache.clear();
  lastSignature = '';
  detailSignature = '';
  previewSignature = '';
  copyScope = '';
  if (state.version) $('version').textContent = t('sidebar.version', { version: state.version });
  if (state.archive_directory) {
    $('connection-status').textContent = t('sidebar.connected');
    $('footer-status').textContent = t('footer.running');
  }
  if (currentUserInfo) renderUserBox(currentUserInfo);
  if (state.sources) {
    syncSourceSelect();
    renderProblems(state.problems || []);
    renderLive();
    route();
  }
});

window.addEventListener('DOMContentLoaded', async () => {
  const me = await loadUser().catch(() => null);
  await initI18n({
    serverLanguage: me?.language || null,
    showPickerIfUnset: true,
    allowServerPersist: me?.role !== 'reader',
  });
  if (me) renderUserBox(me);
  await refresh();
  route();
  setInterval(() => refresh('poll'), REFRESH_MS);
});
