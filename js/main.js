import { mountLibrary } from './library.js';
import { mountEditor } from './editor.js';
import { mountPresent } from './present.js';
import { mountStageView } from './stageview.js';

let app = document.getElementById('app');
let cleanup = null;

// 공유 주소(다른 스트리머의 브라우저 소스)로 열린 경우에는 방송 화면만 보여 준다
const REMOTE = !['localhost', '127.0.0.1'].includes(location.hostname);

async function route() {
  let [, view = '', param = ''] = location.hash.split('/');
  if (REMOTE) [view, param] = ['stage', ''];
  await cleanup?.();
  cleanup = null;
  // 화면을 바꿀 때마다 그릇을 새로 만든다. 그러지 않으면 이전 화면이 걸어 둔 클릭 처리가 쌓여서
  // '새 이야기'가 여러 개 만들어지거나 삭제가 여러 번 실행된다.
  const fresh = app.cloneNode(false);
  app.replaceWith(fresh);
  app = fresh;
  app.className = 'view-' + (view || 'library');
  const mount = { edit: mountEditor, present: mountPresent, stage: mountStageView }[view] || mountLibrary;
  try {
    cleanup = await mount(app, param);
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="fatal"><p>화면을 여는 중 문제가 생겼습니다.</p><pre></pre><a href="#/">목록으로</a></div>`;
    app.querySelector('pre').textContent = e.message;
  }
}
window.addEventListener('hashchange', route);
route();
