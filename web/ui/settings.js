import { syncSettings } from '../core/settings.js';

export function readSettings(anchorList, radiusInput) {
  return syncSettings(anchorList.times(), radiusInput.valueAsNumber);
}

export function resetSettings(anchorList, defaults, radiusInput) {
  anchorList.reset(defaults);
  radiusInput.value = radiusInput.defaultValue;
}
