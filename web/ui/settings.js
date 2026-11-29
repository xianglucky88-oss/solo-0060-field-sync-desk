import { syncSettings } from '../core/settings.js';
export function readSettings(inputs) {
  return syncSettings(...inputs.map(input=>input.valueAsNumber));
}
export function resetSettings(inputs) {
  for(const input of inputs) input.value=input.defaultValue;
}
