import { aliasFixture } from './fixture.js';

// 内置演示即验收场景一：16 kHz 主机 / 48 kHz 备机，3 kHz 拍板与 13 kHz 干扰同窗。
export function demoTracks() {
  const { reference,recording }=aliasFixture();
  return { reference,recording };
}
