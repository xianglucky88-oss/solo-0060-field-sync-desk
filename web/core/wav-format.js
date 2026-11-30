/** Validates a standalone PCM16 `fmt ` chunk and returns its channel count and rate. */
export function wavFormat(view) {
  if(!view || view.byteLength<16 || view.getUint16(0,true)!==1 || view.getUint16(14,true)!==16) throw new Error('仅支持 PCM16 WAV。');
  const channels=view.getUint16(2,true), rate=view.getUint32(4,true);
  if(channels<1 || channels>2 || rate<8000 || rate>96000 || view.getUint16(12,true)!==channels*2) throw new Error('只支持 8–96 kHz 单声道或立体声。');
  return { channels,rate };
}
