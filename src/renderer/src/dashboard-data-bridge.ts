/** Runs before dashboard scripts, inside the opaque HTML sandbox. */
export function dashboardDataScript(channel: string): string {
  return `<script>(() => {
    const channel = ${JSON.stringify(channel)};
    const pending = new Map();
    let sequence = 0;
    window.addEventListener('message', (event) => {
      if (event.source !== parent || event.data?.type !== 'refraction-dashboard:reply' || event.data.channel !== channel) return;
      const request = pending.get(event.data.id);
      if (!request) return;
      pending.delete(event.data.id);
      clearInterval(request.retry);
      clearTimeout(request.timer);
      if (event.data.ok) request.resolve(event.data.value);
      else request.reject(new Error(event.data.error || '工作台数据操作失败'));
    });
    const request = (action, key, value) => new Promise((resolve, reject) => {
      const id = String(++sequence);
      const send = () => {
        try { parent.postMessage({ type: 'refraction-dashboard:request', channel, id, action, key, value }, '*'); }
        catch (error) { const request = pending.get(id); if (request) { clearInterval(request.retry); clearTimeout(request.timer); pending.delete(id); reject(error); } }
      };
      const timer = setTimeout(() => { const request = pending.get(id); if (request) clearInterval(request.retry); pending.delete(id); reject(new Error('工作台数据操作超时')); }, 15000);
      const retry = setInterval(send, 100);
      pending.set(id, { resolve, reject, timer, retry });
      send();
    });
    Object.defineProperty(window, 'dashboardData', { value: Object.freeze({
      get: (key) => request('get', key),
      set: (key, value) => request('set', key, value),
      delete: (key) => request('delete', key),
      keys: () => request('keys')
    }), writable: false, configurable: false });
  })();</script>`;
}
