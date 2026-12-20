// 방송 프로그램(OBS·FreecShot)의 브라우저 소스에 넣을 주소와 안내
import { toast } from './util.js';

export const STAGE_URL = `${location.origin}/#/stage`;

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
    </div></div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.dataset.x !== undefined) wrap.remove();
    if (e.target.dataset.copy !== undefined) navigator.clipboard.writeText(STAGE_URL).then(() => toast('주소를 복사했습니다'));
  });
}


export function copyStageUrl() {
  navigator.clipboard.writeText(STAGE_URL).then(() => toast('방송 소스 주소를 복사했습니다'), () => toast('복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.', 3500));
}
