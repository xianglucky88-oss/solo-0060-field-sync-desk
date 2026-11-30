import { MIN_ANCHORS, MAX_ANCHORS } from '../core/settings.js';

// 管理可增删的锚点时间输入框，返回读取当前值与重置的接口。
export function createAnchorList(container, { onChange }) {
  let inputs = [];

  function makeInput(value) {
    const wrap = document.createElement('label');
    wrap.className = 'anchor-row';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.step = '.01';
    input.value = value;
    input.setAttribute('aria-label', '锚点时间（秒）');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '移除';
    remove.className = 'remove-anchor';
    remove.onclick = () => {
      if (inputs.length <= MIN_ANCHORS) return;
      wrap.remove();
      inputs = inputs.filter(item => item !== input);
      syncRemoveButton();
      onChange();
    };
    input.addEventListener('input', onChange);
    wrap.append(input, remove);
    return { wrap, input };
  }

  function syncRemoveButton() {
    container.querySelectorAll('.remove-anchor').forEach(button => {
      button.disabled = inputs.length <= MIN_ANCHORS;
    });
  }

  function addAnchor(value = '') {
    if (inputs.length >= MAX_ANCHORS) return;
    const { wrap, input } = makeInput(value);
    container.appendChild(wrap);
    inputs.push(input);
    syncRemoveButton();
    return input;
  }

  function reset(values) {
    container.replaceChildren();
    inputs = [];
    for (const value of values) addAnchor(value);
    syncRemoveButton();
  }

  function times() {
    return inputs.map(input => input.valueAsNumber);
  }

  return {
    addAnchor,
    reset,
    times,
    get count() { return inputs.length; },
    get max() { return MAX_ANCHORS; },
  };
}
