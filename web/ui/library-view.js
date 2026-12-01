import { el } from './dom.js';
import { ROLE_BACKUP, ROLE_PRIMARY, ROLE_UNKNOWN, ISSUE_TEXT, roleLabel } from '../core/recording.js';
import { windowText, recordingWindow } from '../core/session.js';
import { formatDate, formatTimeOfDay } from '../core/calendar.js';

const ISSUE_CLASS = {
  'date-missing': 'warn', 'date-invalid': 'bad', 'time-reference-missing': 'warn',
  'time-conflict': 'bad', 'role-unknown': 'warn'
};

function statusChips(recording) {
  if(!recording.issues.length) return [el('span', { class: 'chip ok' }, '元数据完整')];
  return recording.issues.map(issue => el('span', { class: `chip ${ISSUE_CLASS[issue] ?? 'warn'}` }, ISSUE_TEXT[issue]));
}

function roleSelect(recording, library) {
  const select = el('select', { 'aria-label': '主备角色', onchange: event => library.setRole(recording.id, event.target.value) });
  for(const [value, label] of [[ROLE_PRIMARY, '主机'], [ROLE_BACKUP, '备机'], [ROLE_UNKNOWN, '未定']]) {
    select.append(el('option', { value, selected: recording.role === value }, label));
  }
  return select;
}

function dateInput(recording, library) {
  return el('input', {
    type: 'text', value: recording.dateText ?? '', placeholder: 'YYYY-MM-DD',
    'aria-label': '补录日期', class: recording.date ? '' : 'missing',
    onchange: event => library.setDate(recording.id, event.target.value)
  });
}

function positionText(recording) {
  if(recording.startOfDay == null) return '首样点日内帧数缺失';
  return `${formatDate(recording.date) ?? '日期缺失'} ${formatTimeOfDay(recording.startOfDay)}`;
}

export function renderEntries(target, descriptors, library) {
  if(!descriptors.length) {
    target.replaceChildren(el('p', { class: 'empty' }, '尚未导入素材。可一次多选广播 WAV / BWF。'));
    return;
  }
  const rows = descriptors.map(recording => el('article', { class: 'entry', dataset: { role: recording.role } },
    el('div', { class: 'entry-head' },
      el('strong', { title: recording.name }, recording.name),
      el('span', { class: 'role-tag' }, roleLabel(recording.role))
    ),
    el('dl', { class: 'entry-meta' },
      el('dt', {}, '开始'), el('dd', {}, positionText(recording)),
      el('dt', {}, '时段'), el('dd', {}, windowText(recordingWindow(recording))),
      el('dt', {}, '采样率'), el('dd', {}, `${recording.rate} Hz`),
      el('dt', {}, '首样点帧'), el('dd', {}, recording.timeReference ?? '—'),
      el('dt', {}, '时长'), el('dd', {}, `${recording.duration.toFixed(2)} s`)
    ),
    el('div', { class: 'entry-chips' }, statusChips(recording)),
    el('div', { class: 'entry-actions' },
      el('label', {}, '角色 ', roleSelect(recording, library)),
      el('label', {}, '日期 ', dateInput(recording, library)),
      el('button', { class: 'ghost', onclick: () => library.remove(recording.id) }, '移除')
    )
  ));
  target.replaceChildren(...rows);
}
