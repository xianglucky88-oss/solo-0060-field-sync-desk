import { readTrack } from './read-file.js';
import { MACHINES } from '../core/analysis.js';

// 按机器身份（甲/乙/丙）挂载入录音；声道位置由身份决定，与文件选择顺序无关。
export function attachSources(root, onTrack, onError) {
  for (const machine of MACHINES) {
    const input = root.getElementById(machine);
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const track = await readTrack(file);
        if (input.files[0] === file) onTrack(machine, track);
      } catch (error) {
        if (input.files[0] === file) onError(error);
      }
    });
  }
}
