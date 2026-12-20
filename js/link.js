// 진행 화면 ↔ 방송 소스 사이의 실시간 연결 (로컬 서버가 중계)
import { uid } from './util.js';

export function connect(role, onMsg) {
  const cid = uid();
  const es = new EventSource(`/api/events?role=${role}&cid=${cid}`);
  es.onmessage = (e) => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  return {
    send(msg) {
      return fetch('/api/msg', { method: 'POST', body: JSON.stringify({ from: cid, msg }), keepalive: true }).catch(() => {});
    },
    close() { es.close(); },
  };
}
