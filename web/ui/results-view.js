import { el } from './dom.js';
import { EVIDENCE_TEXT, windowText, recordingWindow } from '../core/session.js';
import { ISSUE_TEXT } from '../core/recording.js';

function nameOf(descriptors, id) {
  return descriptors.get(id)?.name ?? id;
}

function pairLabel(descriptors, pair) {
  return `${nameOf(descriptors, pair[0])} ✕ ${nameOf(descriptors, pair[1])}`;
}

function evidenceChips(evaluation) {
  return evaluation.evidence.map(tag => el('span', {
    class: `chip ${['same-day-reading', 'date-conflict', 'time-conflict'].includes(tag) ? 'bad'
      : ['shared-echo', 'overlap-same-take', 'overnight-same-take'].includes(tag) ? 'ok' : 'warn'}`
  }, EVIDENCE_TEXT[tag] ?? tag));
}

function confirmedCard(item, descriptors, library) {
  const primary = descriptors.get(item.pair[0]), backup = descriptors.get(item.pair[1]);
  return el('article', { class: 'session confirmed' },
    el('header', {}, el('h3', {}, `已确认 · ${primary.name} ／ ${backup.name}`), el('span', { class: 'badge ok' }, item.pinned ? '声务指定' : '自动确认')),
    el('dl', { class: 'session-meta' },
      el('dt', {}, '主机时段'), el('dd', {}, windowText(recordingWindow(primary))),
      el('dt', {}, '备机时段'), el('dd', {}, windowText(recordingWindow(backup))),
      el('dt', {}, '重叠'), el('dd', {}, `${item.overlap.toFixed(2)} s`),
      el('dt', {}, '对齐偏移'), el('dd', {}, `${(item.expectedOffset * 1000).toFixed(1)} ms`),
      el('dt', {}, '共响系数'), el('dd', {}, item.score?.toFixed(3) ?? '—'),
      el('dt', {}, '漂移'), el('dd', {}, item.clock ? `${(item.clock.drift * 1e6).toFixed(0)} ppm` : '—')
    ),
    el('div', { class: 'entry-chips' }, evidenceChips(item)),
    el('div', { class: 'session-actions' },
      el('button', { class: 'primary', onclick: () => item.onDeliver?.(item) }, '生成对齐备机 WAV'),
      el('button', { onclick: () => item.onPreview?.(item) }, '试听对齐'),
      item.pinned ? el('button', { class: 'ghost', onclick: () => library.undecide(item.pair[0], item.pair[1]) }, '撤销指定') : null
    )
  );
}

function disputedCard(item, descriptors, library) {
  return el('article', { class: 'session disputed' },
    el('header', {}, el('h3', {}, `待声务决定 · ${pairLabel(descriptors, item.pair)}`), el('span', { class: 'badge warn' }, '存在争用')),
    el('p', { class: 'hint' }, '该配对能组成最优场次，但并非所有最优安排都包含它。选定后其余争用自动让步。'),
    el('dl', { class: 'session-meta' },
      el('dt', {}, '重叠'), el('dd', {}, `${item.overlap.toFixed(2)} s`),
      el('dt', {}, '共响系数'), el('dd', {}, item.score?.toFixed(3) ?? '—')
    ),
    el('div', { class: 'entry-chips' }, evidenceChips(item)),
    el('div', { class: 'session-actions' },
      el('button', { onclick: () => library.pin(item.pair[0], item.pair[1]) }, '采用此配对'),
      el('button', { class: 'ghost', onclick: () => library.exclude(item.pair[0], item.pair[1]) }, '排除')
    )  );
}

function heldCard(item, descriptors) {
  const recording = item.recording;
  return el('article', { class: 'session held' },
    el('header', {}, el('h3', {}, `待核 · ${recording.name}`), el('span', { class: 'badge warn' }, '未交付')),
    el('p', { class: 'hint' }, ISSUE_TEXT[item.reason] ?? '缺少同场证据'),
    el('ul', { class: 'reasons' }, item.blockers.map(text => el('li', {}, text)))
  );
}

export function renderResults(target, plan, descriptors, library) {
  const sections = [];
  sections.push(el('p', { class: 'summary' },
    `最多可确认 ${plan.maximum} 场；已确认 ${plan.confirmed.length} 场，待决定 ${plan.disputed.length} 对，待核 ${plan.held.length} 份。`));
  for(const warning of plan.pinWarnings) sections.push(el('p', { class: 'warning' }, `指定配对未生效：${warning.warning}`));
  const confirmed = el('div', { class: 'cards' }, plan.confirmed.length ? plan.confirmed.map(item => confirmedCard(item, descriptors, library)) : [el('p', { class: 'empty' }, '没有可自动确认的场次。')]);
  sections.push(el('h3', { class: 'section-title' }, '已确认场次'), confirmed);
  if(plan.disputed.length) sections.push(el('h3', { class: 'section-title' }, '争用待定'), el('div', { class: 'cards' }, plan.disputed.map(item => disputedCard(item, descriptors, library))));
  if(plan.held.length) sections.push(el('h3', { class: 'section-title' }, '待核素材'), el('div', { class: 'cards' }, plan.held.map(item => heldCard(item, descriptors))));
  target.replaceChildren(...sections);
}
