'use strict';

let copyScope = '';
let copyRequest = 0;
let copyReport = null;
let copySite = '';
function locationKindLabel(kind) {
  return t('copies.kind.' + kind);
}

function updateCopyScope(id, visible, logs) {
  $('site-storage').hidden = !visible;
  const scope = JSON.stringify([id, visible, logs.map(s => [s.source, s.input, s.archive,
    s.enabled, s.detached, s.retention, s.completed_dir, s.remove_rotated, s.entries > 0])]);
  if (scope === copyScope) return;
  copyScope = scope;
  copySite = id;
  copyReport = null;
  copyRequest++;
  $('site-matches').open = false;
  $('site-matches').hidden = true;
  if (visible) loadCopyReport(id, false);
}

function currentCopyPage(id, request) {
  return request === copyRequest && location.hash === '#site/' + id;
}

async function loadCopyReport(id, external) {
  const request = ++copyRequest;
  const summary = $('site-space');
  summary.textContent = external ? t('copies.scanning_external') : t('copies.counting');
  $('site-recount').disabled = $('site-scan').disabled = true;
  try {
    const result = await api(external ? 'site-duplicates' : 'site-copies', { site: id });
    if (!currentCopyPage(id, request)) return;
    copyReport = result;
    const time = new Date().toLocaleTimeString(getLocale());
    summary.textContent = t('copies.summary', {
      files: result.original_files,
      orig_size: formatSize(result.original_bytes),
      partial: result.incomplete_originals ? t('site.partial_measure') : '',
      archives: result.archives,
      arch_size: formatSize(result.archive_bytes),
      time,
    });
    renderCopyMatches(result, external);
    detailSignature = '';
    renderSite(id);
  } catch (error) {
    if (currentCopyPage(id, request)) summary.textContent = error.message;
  } finally {
    if (currentCopyPage(id, request)) $('site-recount').disabled = $('site-scan').disabled = false;
  }
}

// Chi ripulisce gli originali di un log, in poche parole (dal conteggio delle posizioni).
function rotationText(source) {
  const group = copyReport?.sources[source.source];
  if (!group) return t('copies.waiting');
  const origin = group.locations.find(l => l.kind !== 'archive');
  return origin ? origin.owner : t('copies.only_loglem');
}

function copyLocations(source) {
  const group = copyReport?.sources[source.source];
  if (!group) return t('copies.waiting');
  const details = element('details');
  details.dataset.key = 'copies-' + source.source;
  details.append(element('summary', t(group.positions === 1 ? 'copies.where_one' : 'copies.where_many', { n: group.positions })));
  const list = element('div', undefined, 'copy-list');
  for (const loc of group.locations) {
    const size = loc.bytes != null ? formatSize(loc.bytes) : (
      ['absent', 'configured', 'unavailable'].includes(loc.state) ? t('copies.state.' + loc.state) : ''
    );
    const row = element('div', undefined, 'copy-row');
    const head = element('div', undefined, 'copy-head');
    head.append(element('strong', locationKindLabel(loc.kind)), element('span', size, 'copy-size'));
    // Una riga breve e colorata dice chi cancella il file; la spiegazione sta dietro un clic.
    const owner = element('div', undefined, 'copy-owner copy-' + loc.level);
    owner.append(element('span', loc.owner));
    if (loc.help) {
      const more = element('details', undefined, 'copy-help');
      more.append(element('summary', loc.level === 'warn' ? t('copies.what_to_do') : t('copies.details')), element('p', loc.help));
      owner.append(more);
    }
    row.append(head, element('code', loc.path, 'copy-path'), owner);
    list.append(row);
  }
  details.append(list);
  if (group.locations.some(loc => loc.kind === 'rotated')) details.append(element('small', t('copies.rotated_note')));
  // Per i file la spiegazione sta già nelle righe sopra; per container e journal serve la durata.
  if (source.input.kind !== 'file' && source.input.kind !== 'folder') {
    const retention = element('details');
    retention.dataset.key = 'retention-' + source.source;
    retention.append(element('summary', t('copies.originals_retention')));
    retention.addEventListener('toggle', () => {
      if (retention.open && retention.childElementCount === 1) retention.append(originalRetentionNote(source.input, source));
    });
    details.append(retention);
  }
  return details;
}

function renderCopyMatches(report, external) {
  const list = $('site-match-list');
  const details = $('site-matches');
  list.replaceChildren();
  details.hidden = false;
  const count = report.matches.length;
  const summary = count
    ? t(count === 1 ? 'copies.match_one' : 'copies.match_many', { n: count })
    : t('copies.match_none');
  $('site-match-count').textContent = summary +
    (report.external ? t('copies.identical_bytes', { size: formatSize(report.external.identical_bytes) }) : '');
  if (external) details.open = true;

  const sources = new Map(state.sources.map(s => [s.source, s]));
  for (const match of report.matches) {
    const source = sources.get(match.source);
    const other = match.external ? null : sources.get(match.other);
    const item = element('div', undefined, 'copy-match');
    item.append(element('strong', t('copies.duplicate_of', { a: source?.label || match.source, b: other?.label || match.other })),
      element('small', t('copies.common_lines', { common: match.common, compared: match.compared })));
    if (other && source && [other, source].every(s => s.enabled && !s.detached) && !document.body.classList.contains('reader')) {
      item.append(element('small', t('copies.pause_hint')));
      for (const s of [source, other]) {
        const button = actionButton(t('copies.pause_btn', { name: s.label || s.source }), async () => {
          await api('duplicate-pause', { site: copySite, name: s.source,
            keep: s === source ? other.source : source.source });
          await refresh(true);
          showNotice(t('copies.paused_notice', { name: s.label || s.source }));
        });
        button.title = t('tooltip.pause');
        item.append(button);
      }
    } else if (match.external) {
      item.append(element('small', t('copies.external_hint')));
    }
    list.append(item);
  }
  if (report.unsampled.length) list.append(element('p', t('copies.unsampled', {
    list: report.unsampled.map(id => sources.get(id)?.label || id).join(', '),
  })));
  if (report.external) {
    const scan = report.external;
    for (const group of scan.identical) {
      const item = element('div', undefined, 'copy-match');
      item.append(element('strong', t('copies.identical_group', { n: group.paths.length, size: formatSize(group.bytes_each) })));
      for (const path of group.paths) item.append(element('small', path, 'path'));
      item.append(element('small', t('copies.identical_note')));
      list.append(item);
    }
    list.append(element('p', t('copies.checked_external', { files: scan.files, streams: scan.streams }) +
      (scan.limited ? t('copies.scan_limited') : '') +
      (scan.unavailable.length ? t('copies.scan_unavailable', { list: scan.unavailable.join(', ') }) : '')));
  }
  list.append(element('small', t('copies.method_note')));
}

document.addEventListener('DOMContentLoaded', () => {
  $('site-scan').addEventListener('click', () => loadCopyReport(copySite, true));
  $('site-recount').addEventListener('click', () => loadCopyReport(copySite, false));
});
