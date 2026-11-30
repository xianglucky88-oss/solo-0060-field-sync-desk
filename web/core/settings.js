export function syncSettings(first,last,radius,delivery='native') {
  if(![first,last,radius].every(Number.isFinite) || first<.07 || last-first<.5 || radius<.02 || radius>1) {
    throw new Error('两个锚点至少相距 0.5 秒，搜索范围为 0.02–1 秒。');
  }
  if(delivery!=='native' && delivery!=='legacy') throw new Error('交付方式只能是 native（备机采样率）或 legacy（原方式）。');
  return { first,last,radius,delivery };
}
