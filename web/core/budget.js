export function readBudget(bytes,label='音频读取') {
  let used=0;
  return {
    limit:bytes,
    get used() { return used; },
    get remaining() { return bytes-used; },
    spend(count) {
      used+=count;
      if(used>bytes) throw new Error(`${label}超过 ${(bytes/2**20).toFixed(0)} MiB 上限，请缩小搜索范围。`);
    },
  };
}
