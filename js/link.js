// 진행 화면 ↔ 방송 소스 사이의 실시간 연결 (로컬 서버가 중계)
import { uid } from './util.js';

// 공유 주소(다른 스트리머의 브라우저 소스)로 열렸는지
const REMOTE = !['localhost', '127.0.0.1'].includes(location.hostname);

export function connect(role, onMsg) {
  const cid = uid();
  let closed = false;
  const deliver = (m) => { try { onMsg(m); } catch (err) { console.error(err); } };
  const send = (msg) => fetch('/api/msg', { method: 'POST', body: JSON.stringify({ from: cid, msg }), keepalive: true }).catch(() => {});

  // 바깥에서 연 방송 소스: 임시 터널이 SSE를 전달하지 않으므로 긴 폴링으로 신호를 받는다
  if (REMOTE) {
    const ctl = new AbortController();
    (async () => {
      let since = ''; // 비워 두면 서버가 마지막 상태부터 보내 준다
      while (!closed) {
        try {
          const r = await fetch(`/api/poll?cid=${cid}&since=${since}`, { cache: 'no-store', signal: ctl.signal });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const d = await r.json();
          since = d.seq;
          for (const m of d.msgs) deliver(m);
        } catch {
          if (closed) return;
          since = ''; // 다시 붙으면 마지막 상태부터 맞춘다
          await new Promise((res) => setTimeout(res, 3000));
        }
      }
    })();
    return { send, close() { closed = true; ctl.abort(); } };
  }

  let es = null, retry = null;
  // 서버가 오류 응답을 주면 EventSource는 스스로 다시 붙지 않는다 → 직접 다시 연결
  const open = () => {
    es = new EventSource(`/api/events?role=${role}&cid=${cid}`);
    es.onmessage = (e) => { try { deliver(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    es.onerror = () => {
      if (closed || es.readyState !== EventSource.CLOSED) return;
      clearTimeout(retry);
      retry = setTimeout(() => { if (!closed) open(); }, 3000);
    };
  };
  open();
  return {
    send,
    // 탭이 닫히는 순간에도 전해지는 신호(보통 fetch는 닫히면서 끊길 수 있다)
    beacon(msg) { try { navigator.sendBeacon('/api/msg', JSON.stringify({ from: cid, msg })); } catch {} },
    close() { closed = true; clearTimeout(retry); es?.close(); },
  };
}
