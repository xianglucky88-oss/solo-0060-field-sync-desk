import { MACHINE_LABELS } from '../core/analysis.js';

// 三对证据齐全时的 2ms 核对结果，以及无法对齐机器的提示。
export function showVerification(target, result) {
  target.replaceChildren();
  if (!result) return;

  for (const machine of result.lost) {
    const p = document.createElement('p');
    const badge = document.createElement('span');
    badge.className = 'badge lost';
    badge.textContent = '无法对齐';
    p.append(badge, ` ${MACHINE_LABELS[machine]}找不到与甲机建立时间关系的证据，已排除出片。`);
    target.append(p);
  }

  if (!result.verification) {
    const p = document.createElement('p');
    p.textContent = '甲–丙之间没有直达共响证据，丙机时刻经乙机传递到甲机轴，不做 2ms 直达核对。';
    target.append(p);
    return;
  }

  const p = document.createElement('p');
  const badge = document.createElement('span');
  badge.className = `badge ${result.verification.pass ? 'ok' : 'lost'}`;
  badge.textContent = result.verification.pass ? '核对通过' : '核对失败';
  p.append(badge, ` 甲–丙共响处直达与经乙间接证据的甲机时刻差（限值 ${result.verification.checks[0].allowedMs} ms）`);
  target.append(p);

  const table = document.createElement('table');
  table.innerHTML = '<thead><tr><th>甲机时刻 (s)</th><th>直达 (ms)</th><th>间接 (ms)</th><th>差值 (ms)</th></tr></thead>';
  const tbody = document.createElement('tbody');
  for (const check of result.verification.checks) {
    const tr = document.createElement('tr');
    tr.className = check.pass ? 'pass' : 'fail';
    tr.innerHTML = `<td>${check.masterTime.toFixed(3)}</td>`
      + `<td>${(check.directTarget * 1000).toFixed(2)}</td>`
      + `<td>${(check.indirectTarget * 1000).toFixed(2)}</td>`
      + `<td>${check.differenceMs.toFixed(3)}</td>`;
    tbody.append(tr);
  }
  table.append(tbody);
  target.append(table);

  if (!result.verification.pass) {
    const fail = document.createElement('p');
    fail.className = 'fail';
    fail.textContent = '差值超过 2 毫秒，这组录音不能交付。';
    target.append(fail);
  }
}
