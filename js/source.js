// 방송 프로그램(OBS·FreecShot)의 브라우저 소스에 넣을 주소와 안내
import { toast, esc } from './util.js';

export const STAGE_URL = `${location.origin}/#/stage`;

const copy = (text, ok) => navigator.clipboard.writeText(text).then(() => toast(ok), () => toast('복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.', 3500));

async function tunnelCall(method) {
  const r = await fetch('/api/tunnel', { method });
  if (!r.ok) throw new Error(r.status === 404 ? '‘빵또스토리 실행’ 창을 닫았다가 다시 실행해 주세요.' : `오류 (${r.status})`);
  return r.json();
}

export function sourceHelp() {
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.innerHTML = `<div class="sheet help">
    <header><h2>방송 소스 연결</h2><span class="grow"></span><button class="btn ghost" data-x>닫기</button></header>
    <div class="pick-body">
      <p>방송 프로그램에 <b>브라우저 소스</b>를 하나 추가하고 아래 주소를 넣어 주세요. 그 소스에는 준비한 이미지·영상·배경음만 나오고, 이 사이트 화면은 방송에 나가지 않습니다.</p>
      <div class="urlbox"><code>${STAGE_URL}</code><button class="btn primary" data-copy>주소 복사</button></div>
      <ol>
        <li><b>OBS</b>: 소스 목록 <kbd>+</kbd> → <b>브라우저</b> → URL에 붙여넣기, 너비 <b>1920</b> · 높이 <b>1080</b></li>
        <li><b>SOOP FreecShot</b>: 소스 추가 → <b>브라우저(웹)</b> 소스 → 같은 주소, 같은 크기</li>
        <li>한 번만 추가해 두면 됩니다. 어떤 이야기를 진행하든 같은 주소를 씁니다.</li>
        <li>‘투명’ 테마는 배경이 비쳐서 내 방송 화면 위에 이미지와 자막만 얹을 수 있습니다.</li>
      </ol>
      <p class="dim">소리는 브라우저 소스에서 재생됩니다. OBS에서 내 귀에도 들리게 하려면 브라우저 소스 속성의 ‘OBS에서 오디오 제어’를 끄거나, 켠 상태라면 오디오 고급 속성에서 ‘모니터링 및 출력’으로 설정해 주세요.</p>
      <p class="dim">방송 프로그램 없이 확인만 하려면 위 주소를 브라우저 새 탭으로 열어 보세요. (그 탭에서 소리가 납니다)</p>
      <h3 class="share-h">다른 스트리머에게 나눠 주기 (합방)</h3>
      <p>위 <code>localhost</code> 주소는 <b>이 PC에서만</b> 열립니다. 다른 스트리머에게 보내면 그 사람 PC에서는 화면이 뜨지 않습니다.
      다른 스트리머 방송에도 같은 화면을 띄우려면 <b>공유 주소</b>를 만들어 보내 주세요. 받는 사람은 빵또스토리를 설치할 필요 없이, 그 주소를 브라우저 소스에 넣기만 하면 됩니다. 진행(넘기기)은 내가 하는 대로 똑같이 따라갑니다.</p>
      <div class="share-box"></div>
      <p class="dim">· 이미지·영상·소리는 내 PC에서 인터넷으로 보내집니다. 영상이 많으면 내 인터넷 업로드 속도가 넉넉해야 합니다.<br>
      · 검은 창을 닫거나 [공유 끄기]를 누르면 주소가 끊깁니다. 빵또스토리를 다시 켜면 주소가 바뀌므로 새 주소를 다시 보내 주세요.<br>
      · 주소를 아는 사람은 지금 진행 중인 화면을 볼 수 있습니다(편집·다른 이야기는 볼 수 없음). 함께 방송할 사람에게만 보내 주세요.</p>
    </div></div>`;
  document.body.appendChild(wrap);
  const box = wrap.querySelector('.share-box');
  let info = null, timer = null;

  function render() {
    const s = info?.state || 'off';
    if (s === 'on') {
      box.innerHTML = `<div class="urlbox"><code>${esc(info.url)}</code><button class="btn primary" data-scopy>공유 주소 복사</button></div>
        <div class="share-row"><span class="${info.viewers ? 'ok' : 'dim'}">${info.viewers ? `● 다른 방송 소스 ${info.viewers}개 연결됨` : '○ 아직 연결된 다른 방송 소스 없음'}</span><span class="grow"></span><button class="btn ghost" data-stop>공유 끄기</button></div>`;
    } else if (s === 'downloading') {
      box.innerHTML = `<div class="share-row"><span>공유 도구(cloudflared) 받는 중… ${info.pct || 0}%  <span class="dim">(처음 한 번만, 약 60MB)</span></span></div>`;
    } else if (s === 'starting') {
      box.innerHTML = `<div class="share-row"><span>공유 주소 만드는 중… <span class="dim">(인터넷에 열릴 때까지 30초~1분쯤 걸립니다)</span></span></div>`;
    } else {
      box.innerHTML = `${s === 'error' ? `<p class="share-err">${esc(info.error || '문제가 생겼습니다.')}</p>` : ''}
        <div class="share-row"><button class="btn primary" data-start>${s === 'error' ? '다시 시도' : '공유 주소 만들기'}</button></div>`;
    }
  }
  async function poll(method = 'GET') {
    clearTimeout(timer);
    if (!document.body.contains(wrap)) return;
    try { info = await tunnelCall(method); }
    catch (e) { info = { state: 'error', error: e.message }; }
    if (!document.body.contains(wrap)) return;
    render();
    timer = setTimeout(poll, ['downloading', 'starting'].includes(info.state) ? 700 : 2500);
  }
  poll();

  wrap.addEventListener('click', (e) => {
    const d = e.target.dataset;
    if (e.target === wrap || d.x !== undefined) { clearTimeout(timer); wrap.remove(); }
    if (d.copy !== undefined) copy(STAGE_URL, '주소를 복사했습니다');
    if (d.scopy !== undefined && info?.url) copy(info.url, '공유 주소를 복사했습니다. 함께 방송할 스트리머에게 보내 주세요.');
    if (d.start !== undefined) { info = { state: 'starting' }; render(); poll('POST'); }
    if (d.stop !== undefined) poll('DELETE');
  });
}


export function copyStageUrl() {
  copy(STAGE_URL, '방송 소스 주소를 복사했습니다');
}
