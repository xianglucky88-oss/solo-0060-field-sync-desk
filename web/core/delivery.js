// 对外下载的准备是异步的；交付瞬间按当前许可重新渲染并编码，
// 因此准备期间被撤回的许可不会出现在交出的文件里。
export function createDelivery(render,encode,tick) {
  return {
    async prepare() {
      await tick();
      return encode(render());
    }
  };
}
