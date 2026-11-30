// 一组秒区间编辑器：添加、逐条移除，变化时回调最新区间列表。
export function attachIntervals({ start,end,add,list },removeLabel,onChange,onError) {
  let items=[];
  function render() {
    list.replaceChildren(...items.map(([a,b],index)=>{
      const li=document.createElement('li');
      li.append(document.createTextNode(`${a.toFixed(2)} – ${b.toFixed(2)} s `));
      const button=document.createElement('button');
      button.type='button'; button.textContent=removeLabel;
      button.onclick=()=>{ items=items.filter((_,at)=>at!==index); render(); onChange(items); };
      li.append(button);
      return li;
    }));
  }
  add.onclick=()=>{
    const a=start.valueAsNumber, b=end.valueAsNumber;
    if(![a,b].every(Number.isFinite) || a<0 || b<=a) { onError('区间需要满足 0 ≤ 起点 < 终点。'); return; }
    items=[...items,[a,b]].sort((x,y)=>x[0]-y[0]);
    render(); onChange(items);
  };
  render();
  return {
    get items() { return items; },
    reset(next) { items=[...next]; render(); onChange(items); }
  };
}
