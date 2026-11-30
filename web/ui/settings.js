import { syncSettings } from '../core/settings.js';
export function readSettings(inputs) {
  const [first,last,radius]=inputs.map(input=>input.valueAsNumber);
  const delivery=document.querySelector('input[name="delivery"]:checked')?.value ?? 'native';
  return syncSettings(first,last,radius,delivery);
}
export function resetSettings(inputs) {
  for(const input of inputs) input.value=input.defaultValue;
  document.querySelector('input[name="delivery"][value="native"]')?.click();
}
