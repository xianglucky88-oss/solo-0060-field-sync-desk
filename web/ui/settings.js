// 从界面读取三对共响证据的输入。
export function readInputs(root, radiusValue) {
  const inputs = {};
  for (const id of ['AB', 'AC', 'BC']) {
    const enabled = root.getElementById(`${id}-enabled`).checked;
    const first = root.getElementById(`${id}-first`).valueAsNumber;
    const last = root.getElementById(`${id}-last`).valueAsNumber;
    inputs[id] = { first, last, radius: radiusValue, enabled };
  }
  return inputs;
}

export function setEdgeEnabled(root, id, enabled) {
  root.getElementById(`${id}-enabled`).checked = enabled;
}

export function setEdgeTimes(root, id, [first, last]) {
  root.getElementById(`${id}-first`).value = first;
  root.getElementById(`${id}-last`).value = last;
}
