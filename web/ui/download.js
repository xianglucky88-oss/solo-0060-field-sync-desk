// 导出多声道 WAV：缓冲已由核心按甲机采样率/帧数、固定声道位置编码完成。
export function download(buffer, filename = 'field-recorders-aligned.wav') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
