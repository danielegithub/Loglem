'use strict';

let policyState = { rules: { classes: {} }, alerts: [] };
let serverMap = [];
const classTemplates = {
  'Accessi amministrativi': { period: { amount: 1, unit: 'years' }, seal: true, backup: true },
  'Accessi web': { period: { amount: 90, unit: 'days' }, max_mb: 1024, mask_ips: true },
  Applicazioni: { period: { amount: 14, unit: 'days' }, max_mb: 300 },
  'Cron e sistema': { period: { amount: 30, unit: 'days' } },
};

function options(id, pairs) {
  const select = $(id),
    previous = select.value;
  select.replaceChildren(...pairs.map(([value, label]) => new Option(label, value)));
  if (pairs.some(([v]) => v === previous)) select.value = previous;
}
function tabulate(id, headings, rows) {
  const table = element('table'),
    head = table.createTHead().insertRow(),
    body = table.createTBody();
  for (const text of headings) head.append(element('th', text));
  for (const row of rows) {
    const tr = body.insertRow();
    for (const [index, value] of row.entries()) {
      const cell = tr.insertCell();
      cell.dataset.label = headings[index];
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
    }
  }
  $(id).replaceChildren(table);
}
function actionButton(label, action) {
  const button = element('button', label);
  button.type = 'button';
  button.addEventListener('click', () => perform(button, action));
  return button;
}
async function saveRule(values) {
  await api('rule-change', values);
  await refresh();
  await loadRulesPage();
  showNotice(t('common.settings_saved'));
}

function ruleFact(list, label, value) {
  const group = element('div');
  const description = element('dd');
  description.append(value);
  group.append(element('dt', label), description);
  list.append(group);
}

function sourceRuleCard(source, backup) {
  const rule = policyState.rules.classes[source.class];
  const card = element('article', undefined, 'source-rule-card');
  const name = element('h3');
  name.append(link(source.label || source.source, '#settings/' + source.source, 'text-link'));
  const group = state.sites[source.site] ? siteDisplayName(state.sites[source.site]) : t('common.unsorted_logs');
  card.append(name, element('p', group + ' · ' + (source.class || t('common.individual_rule')), 'muted'));

  const summary = element('dl', undefined, 'rule-summary');
  ruleFact(summary, t('rules.fact.retention'), periodText(sourcePeriod(source)));
  ruleFact(summary, t('rules.fact.first_line'), source.earliest ? formatDate(source.earliest) : t('rules.fact.no_lines'));
  ruleFact(summary, t('rules.fact.space'), formatSize(source.archive_bytes));
  card.append(summary);

  const details = element('details');
  details.append(element('summary', t('rules.fact.details')));
  const facts = element('dl', undefined, 'rule-details');
  ruleFact(facts, t('rules.fact.origin'), element('code', source.origin));
  ruleFact(facts, t('rules.fact.archive'), element('code', source.archive));
  if (rule?.reason) ruleFact(facts, t('rules.fact.reason'), rule.reason);
  if (rule?.max_mb) ruleFact(facts, t('rules.fact.quota'), rule.max_mb + ' MiB');
  ruleFact(facts, t('rules.fact.encryption'), t('rules.fact.plaintext'));
  ruleFact(facts, t('rules.fact.proof'), source.proof ? (source.proof.tsa ? t('rules.fact.proof_tsa') : t('rules.fact.proof_seal')) : t('rules.fact.proof_off'));
  ruleFact(facts, t('rules.fact.backup'), backup && (!backup.classes_only || rule?.backup) ? t('rules.fact.backup_every', { hours: backup.hours }) : t('rules.fact.backup_none'));
  details.append(facts);
  details.addEventListener('toggle', () => {
    if (details.open && !facts.dataset.originals) {
      ruleFact(facts, t('rules.fact.originals'), originalRetentionNote(source.input, source));
      facts.dataset.originals = 'loaded';
    }
  });
  card.append(details);
  return card;
}

async function loadRulesPage() {
  policyState = await api('rules');
  const sources = state.sources.map((s) => [s.source, s.label || s.source]);
  const classes = Object.keys(policyState.rules.classes).sort();
  const config = policyState.rules.remote;
  options('assign-source', sources);
  options('proof-source', sources);
  options('alert-source', [['', t('logs.all_sources')], ...sources]);
  options('assign-class', [['', t('common.individual_rule')], ...classes.map((n) => [n, n])]);
  options('class-picker', [
    ['', t('rules.new_class')],
    ...classes.map((n) => [n, n]),
    ...Object.keys(classTemplates)
      .filter((n) => !classes.includes(n))
      .map((n) => [n, t('rules.template_prefix', { name: n })]),
  ]);
  $('known-sites').replaceChildren(
    ...orderedSites().map(s => new Option(siteDisplayName(s), siteInputValue(s))),
  );
  $('total-quota').value = policyState.rules.max_mb;
  populateClass();
  populateAssignment();
  populateProof();
  const cards = state.sources.map(source => sourceRuleCard(source, config));
  $('source-rules').replaceChildren(...(cards.length ? cards : [element('p', t('rules.none'))]));
  $('alert-list').replaceChildren(
    ...policyState.alerts.map((r) => {
      const line = element('p');
      const detail =
        r.kind === 'pattern'
          ? r.text + ' · ' + r.count + ' / ' + r.minutes + ' min'
          : r.megabytes + ' MiB';
      line.append(
        element('span', r.name + ' · ' + detail + ' '),
        actionButton(t('common.remove'), () => saveRule({ action: 'remove_alert', name: r.name })),
      );
      return line;
    }),
  );
  $('backup-dest').value = config?.destination || '';
  $('backup-key').value = config?.recipient || '';
  $('backup-hours').value = config?.hours || 24;
  $('backup-selected').checked = !!config?.classes_only;
  $('send-backup').disabled = $('stop-backup').disabled = !config;
  showBackupStatus(policyState.backup_status);
}
function showBackupStatus(s) {
  $('backup-status').textContent =
    (s.message || t('rules.backup_none_yet')) +
    (s.success ? t('rules.backup_last_ok', { date: new Date(s.success * 1000).toLocaleString(getLocale()) }) : '');
}
function populateAssignment() {
  const s = state.sources.find((s) => s.source === $('assign-source').value);
  const site = state.sites[s?.site];
  $('assign-site').value = site ? siteInputValue(site) : '';
  $('assign-class').value = s?.class || '';
}
function populateProof() {
  const s = state.sources.find((s) => s.source === $('proof-source').value);
  $('proof-on').checked = !!s?.proof;
  $('proof-tsa').value = s?.proof?.tsa || '';
  $('proof-report').textContent = s?.class ? t('rules.proof_by_class', { name: s.class }) : '';
  for (const control of [
    $('proof-on'),
    $('proof-tsa'),
    $('proof-form').querySelector('button:not([type])'),
  ])
    control.disabled = !!s?.class;
}
function populateClass() {
  const name = $('class-picker').value;
  const c = policyState.rules.classes[name] || classTemplates[name] || {};
  $('class-name').value = name;
  $('class-name').readOnly = !!policyState.rules.classes[name];
  $('class-reason').value = c.reason || '';
  $('class-duration').value = c.period?.amount || 28;
  $('class-unit').value = c.period?.unit || 'days';
  $('class-quota').value = c.max_mb || 0;
  $('class-mask').checked = !!c.mask_ips;
  $('class-proof').checked = !!c.seal;
  $('class-tsa').value = c.tsa || '';
  $('class-compress').checked = !!c.compress;
  $('class-backup').checked = !!c.backup;
  $('delete-class').disabled = !policyState.rules.classes[name];
}
function submitForm(id, fn) {
  $(id).addEventListener('submit', (e) => {
    e.preventDefault();
    perform(e.submitter, () => fn(e.submitter));
  });
}
$('class-picker').onchange = populateClass;
$('assign-source').onchange = populateAssignment;
$('proof-source').onchange = populateProof;
submitForm('class-form', async () => {
  const name = $('class-name').value.trim();
  if (
    state.sources.some((s) => s.class === name) &&
    !confirm(t('rules.confirm_class'))
  )
    return;
  await saveRule({
    action: 'class',
    name,
    class: {
      reason: $('class-reason').value.trim(),
      period: readPeriod('class-duration', 'class-unit'),
      max_mb: Number($('class-quota').value),
      seal: $('class-proof').checked,
      tsa: $('class-tsa').value || null,
      mask_ips: $('class-mask').checked,
      compress: $('class-compress').checked,
      backup: $('class-backup').checked,
    },
  });
  $('class-picker').value = name;
  populateClass();
});
$('delete-class').onclick = () =>
  perform($('delete-class'), () =>
    saveRule({ action: 'remove_class', name: $('class-picker').value }),
  );
submitForm('assignment', () => {
  const source = $('assign-source').value,
    cls = $('assign-class').value;
  if (
    cls &&
    cls !== state.sources.find((s) => s.source === source)?.class &&
    !confirm(t('rules.confirm_assign', { name: cls }))
  )
    return;
  return saveRule({ action: 'assign', source, site: $('assign-site').value, class: cls || null });
});
submitForm('quota-form', () => {
  const max_mb = Number($('total-quota').value);
  if (max_mb && !confirm(t('rules.confirm_quota'))) return;
  return saveRule({ action: 'space', max_mb });
});
submitForm('proof-form', () =>
  saveRule({
    action: 'proof',
    source: $('proof-source').value,
    enabled: $('proof-on').checked,
    tsa: $('proof-tsa').value || null,
  }),
);
$('verify-proof').onclick = () =>
  perform($('verify-proof'), async () => {
    $('proof-report').textContent = (
      await api('proof-verify', { source: $('proof-source').value })
    ).message;
  });
$('alert-kind').onchange = () => {
  const pattern = $('alert-kind').value === 'pattern';
  $('alert-text-label').hidden = $('alert-time-label').hidden = !pattern;
  $('alert-text').required = pattern;
  $('alert-threshold').textContent = pattern ? t('system.alerts_threshold_count') : t('system.alerts_threshold_mb');
  $('alert-source').disabled = $('alert-kind').value === 'free_space';
};
submitForm('alert-form', () => {
  const kind = $('alert-kind').value,
    rule = { name: $('alert-name').value, kind };
  if (kind !== 'free_space') rule.source = $('alert-source').value || null;
  if (kind === 'pattern')
    Object.assign(rule, {
      text: $('alert-text').value,
      count: Number($('alert-value').value),
      minutes: Number($('alert-minutes').value),
    });
  else rule.megabytes = Number($('alert-value').value);
  return saveRule({ action: 'alert', rule });
});
submitForm('local-backup', async (button) => {
  $('local-result').textContent = (
    await api('backup-' + button.value, { target: $('backup-path').value })
  ).message;
});
submitForm('schedule-form', () =>
  saveRule({
    action: 'schedule',
    schedule: {
      hours: Number($('backup-hours').value),
      recipient: $('backup-key').value.trim(),
      destination: $('backup-dest').value.trim(),
      classes_only: $('backup-selected').checked,
    },
  }),
);
$('stop-backup').onclick = () =>
  perform($('stop-backup'), () => saveRule({ action: 'schedule', schedule: null }));
$('send-backup').onclick = () =>
  perform($('send-backup'), async () => {
    $('backup-status').textContent = (await api('backup-transfer')).message;
  });
$('backup-refresh').onclick = () =>
  perform($('backup-refresh'), async () => showBackupStatus((await api('rules')).backup_status));
$('scan-server').onclick = () =>
  perform($('scan-server'), async () => {
    $('map-notes').textContent = t('inventory.scanning');
    const map = await api('inventory');
    serverMap = map.items;
    $('map-notes').textContent = [t('inventory.found', { n: serverMap.length }), ...map.notes].join(
      ' · ',
    );
    renderMap();
  });
$('only-unlinked').onchange = renderMap;
function measureSize(item) {
  if (!['journal', 'podman', 'docker'].includes(item.kind)) return t('common.unavailable');
  const result = element('span');
  result.append(
    actionButton(t('inventory.measure_btn'), async () => {
      const measured = await api('inventory-size', {
        kind: item.kind,
        journal: item.journal,
        container: item.container,
      });
      result.textContent = t('inventory.measured', { size: formatSize(measured.bytes) });
    }),
  );
  return result;
}
function renderMap() {
  const rows = serverMap
    .filter((i) => !$('only-unlinked').checked || !i.connected.length)
    .map((i) => [
      i.program,
      i.path || i.name,
      i.bytes == null ? measureSize(i) : formatSize(i.bytes),
      i.connected.join(', ') || t('inventory.to_connect'),
      i.connected.length
        ? ''
        : actionButton(t('inventory.connect_btn'), () => {
            const source = { kind: i.kind };
            if (i.path) source.path = i.path;
            if (i.container) source.container = i.container;
            if (i.journal) source.journal = i.journal;
            return addFromMap(source, i.program + ' · ' + (i.path || i.name));
          }),
    ]);
  tabulate('map-result', [t('inventory.col.type'), t('inventory.col.path'), t('inventory.col.space'), t('inventory.col.links'), ''], rows);
}
for (const id of ['search-site', 'search-question'])
  $(id).onchange = () => {
    stopLive();
    if (id === 'search-site') {
      const site = $('search-site').value;
      history.replaceState(null, '', site ? '#logs/site/' + site : '#logs');
      syncSourceSelect();
    }
    renderLogStatus();
    const scoped = !!$('search-site').value || !!$('search-question').value;
    $('live').disabled = scoped;
    if (scoped) $('live').checked = false;
    search();
  };
