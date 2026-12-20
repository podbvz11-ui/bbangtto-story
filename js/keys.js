// 단축키: 버튼마다 키보드 키를 연결하고, 사용자가 직접 바꿀 수 있다. (이 PC의 브라우저에 저장)
import { esc, toast } from './util.js';

const pad = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`pad${n}`, `효과음 패드 ${n}번`, [`Digit${n}`]]);

// [id, 이름, 기본 키들]
export const GROUPS = [
  { id: 'present', name: '방송 진행 화면', actions: [
    ['next', '다음 장면 / 가림 공개', ['ArrowRight', 'Space', 'PageDown', 'Enter']],
    ['prev', '이전 장면', ['ArrowLeft', 'PageUp']],
    ['first', '첫 장면으로', ['Home']],
    ['last', '마지막 장면으로', ['End']],
    ['black', '암전 켜기/끄기', ['KeyB']],
    ['bgm', '배경음 멈춤/재생', ['KeyM']],
    ['vplay', '영상 재생/일시정지', ['KeyP']],
    ['vstart', '영상 처음부터', ['KeyN']],
    ['vback', '영상 10초 뒤로', ['Comma']],
    ['vfwd', '영상 10초 앞으로', ['Period']],
    ['volUp', '전체 음량 올리기', ['ArrowUp']],
    ['volDown', '전체 음량 내리기', ['ArrowDown']],
    ['clock', '경과 시간 0으로', ['KeyR']],
    ['tv', '연출: TV 끄기/켜기', ['KeyT']],
    ['fx_static', '연출: 지지직', ['KeyZ']],
    ['fx_glitch', '연출: 글리치', ['KeyX']],
    ['fx_shake', '연출: 쿵! 흔들림', ['KeyC']],
    ['fx_flash', '연출: 번쩍', ['KeyV']],
    ['fx_flicker', '연출: 정전 깜빡임', ['KeyF']],
    ['fx_red', '연출: 붉은 경고', ['KeyG']],
    ['fx_jump', '연출: 깜짝!', ['KeyQ']],
    ['fx_hand', '연출: 손자국 쾅', ['KeyW']],
    ['fx_crack', '연출: 화면 깨짐', ['KeyE']],
    ['fx_eyes', '연출: 어둠 속 눈', ['KeyA']],
    ['fx_shadow', '연출: 그림자 스침', ['KeyS']],
    ['fx_dark', '연출: 불 꺼짐', ['KeyD']],
    ['fx_lightning', '연출: 번개', ['KeyY']],
    ['fx_invert', '연출: 심령 반전', ['KeyU']],
    ['fx_pulse', '연출: 심장 박동', ['KeyH']],
    ['fx_tunnel', '연출: 시야가 조여옴', ['KeyJ']],
    ['fx_creep', '연출: 서서히 다가감', ['KeyK']],
    ['fx_knock', '연출: 똑똑똑', ['KeyL']],
    ['fx_quake', '연출: 땅울림', ['KeyI']],
    ['fx_blood', '연출: 피가 흘러내림', ['KeyO']],
    ...pad,
    ['source', '방송 소스 연결 안내 열기', []],
    ['keys', '단축키 설정 열기', ['Alt+KeyK']],
    ['back', '편집 화면으로 돌아가기', []],
  ] },
  { id: 'edit', name: '편집 화면', actions: [
    ['up', '위 장면 선택', ['ArrowUp']],
    ['down', '아래 장면 선택', ['ArrowDown']],
    ['addImage', '+ 이미지 장면', ['Alt+Digit1']],
    ['addSplit', '+ 나란히 장면', ['Alt+Digit2']],
    ['addVideo', '+ 영상 장면', ['Alt+Digit3']],
    ['addTitle', '+ 제목 장면', ['Alt+Digit4']],
    ['addText', '+ 글 장면', ['Alt+Digit5']],
    ['dup', '장면 복제', ['Ctrl+KeyD']],
    ['del', '장면 삭제', ['Delete']],
    ['undo', '되돌리기', ['Ctrl+KeyZ']],
    ['library', '자료함 열기', ['Alt+KeyL']],
    ['mytheme', '내 테마 만들기/고치기', ['Alt+KeyT']],
    ['present', '방송 진행 시작', ['Alt+KeyP']],
    ['source', '방송 소스 주소 열기', []],
    ['keys', '단축키 설정 열기', ['Alt+KeyK']],
    ['back', '목록으로 돌아가기', []],
  ] },
  { id: 'library', name: '이야기 목록', actions: [
    ['new', '+ 새 이야기', ['Alt+KeyN']],
    ['import', '가져오기', ['Alt+KeyI']],
    ['copyurl', '방송 소스 주소 복사', ['Alt+KeyC']],
    ['srchelp', '연결 방법 열기', []],
    ['keys', '단축키 설정 열기', ['Alt+KeyK']],
  ] },
];

const LS = 'bbangtto.keys';
let custom = {};
try { custom = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {}
const persist = () => localStorage.setItem(LS, JSON.stringify(custom));
const group = (scope) => GROUPS.find((g) => g.id === scope);

export function keysOf(scope, id) {
  return custom[`${scope}.${id}`] ?? group(scope).actions.find((a) => a[0] === id)?.[2] ?? [];
}

// 한글 입력 상태와 상관없이 같은 키로 인식하도록 '자판 위치'(code) 기준으로 읽는다
export function comboOf(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key) || !e.code) return null;
  return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code;
}

const NAMES = { ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', Enter: 'Enter', NumpadEnter: 'Num Enter', Escape: 'Esc', Backspace: '⌫', Delete: 'Del', PageUp: 'PgUp', PageDown: 'PgDn', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
export function keyLabel(combo) {
  const parts = combo.split('+');
  const code = parts.pop();
  const name = NAMES[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
  return [...parts, name].join('+');
}
export const hint = (scope, id) => { const k = keysOf(scope, id)[0]; return k ? `<kbd>${esc(keyLabel(k))}</kbd>` : ''; };

// 화면 안의 [data-key="동작"] 자리에 현재 단축키를 표시한다
export function paintHints(root, scope) {
  root.querySelectorAll('[data-key]').forEach((el) => { el.innerHTML = hint(scope, el.dataset.key); });
}

// handlers: { 동작id: 함수 }. 해제 함수를 돌려준다.
export function bindKeys(scope, handlers) {
  const on = (e) => {
    if (e.metaKey || e.isComposing || document.querySelector('.modal')) return;
    const c = comboOf(e);
    if (!c) return;
    const t = e.target;
    const typing = t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.tagName === 'INPUT' && !['range', 'checkbox', 'button'].includes(t.type));
    if (typing && !(e.altKey || /^F\d+$/.test(e.code))) return;
    for (const [id] of group(scope).actions) {
      if (handlers[id] && keysOf(scope, id).includes(c)) {
        e.preventDefault();
        if (!e.repeat || /^(vol|up|down)/.test(id)) handlers[id]();
        return;
      }
    }
  };
  document.addEventListener('keydown', on);
  return () => document.removeEventListener('keydown', on);
}

// 단축키 설정 창. 닫히면 resolve.
export function openKeySettings(scope) {
  return new Promise((resolve) => {
    let tab = scope || 'present';
    let capture = null; // 키 입력을 기다리는 동작 id
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.tabIndex = -1;
    wrap.innerHTML = `<div class="sheet keysheet">
      <header><h2>단축키</h2><div class="tabs"></div><span class="grow"></span>
        <button class="btn" data-reset>이 화면 기본값으로</button><button class="btn primary" data-x>완료</button></header>
      <div class="pick-body"></div>
      <footer>‘+ 키 추가’를 누른 뒤 원하는 키(또는 Ctrl·Alt·Shift 조합)를 누르세요. 한 동작에 여러 키를 넣을 수 있고, 다른 동작이 쓰던 키를 넣으면 그쪽에서는 빠집니다. 글을 입력하는 중에는 Alt 조합과 F키만 작동합니다.</footer></div>`;
    document.body.appendChild(wrap);
    const body = wrap.querySelector('.pick-body');

    function render() {
      wrap.querySelector('.tabs').innerHTML = GROUPS.map((g) => `<button class="${g.id === tab ? 'on' : ''}" data-tab="${g.id}">${g.name}</button>`).join('');
      body.innerHTML = `<ul class="klist">${group(tab).actions.map(([id, name]) => `<li>
        <span class="kname">${esc(name)}</span>
        <span class="kchips">${keysOf(tab, id).map((k) => `<span class="chip">${esc(keyLabel(k))}<button data-rm="${id}" data-k="${esc(k)}" title="이 키 빼기">×</button></span>`).join('')}
        ${capture === id ? '<span class="chip wait">키를 누르세요… (Esc 취소)</span>' : `<button class="btn sm ghost" data-add="${id}">+ 키 추가</button>`}</span></li>`).join('')}</ul>`;
    }
    const set = (id, keys) => { custom[`${tab}.${id}`] = keys; persist(); };
    function close() { wrap.remove(); resolve(); }

    wrap.addEventListener('click', (e) => {
      const t = e.target;
      if (t === wrap || t.dataset.x !== undefined) return close();
      if (t.dataset.tab) { tab = t.dataset.tab; capture = null; }
      if (t.dataset.add) capture = t.dataset.add;
      if (t.dataset.rm) set(t.dataset.rm, keysOf(tab, t.dataset.rm).filter((k) => k !== t.dataset.k));
      if (t.dataset.reset !== undefined) {
        if (!confirm(`‘${group(tab).name}’의 단축키를 모두 기본값으로 되돌릴까요?`)) return;
        for (const [id] of group(tab).actions) delete custom[`${tab}.${id}`];
        persist();
        capture = null;
      }
      render();
      wrap.focus();
    });
    wrap.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (!capture) { if (e.key === 'Escape') close(); return; }
      e.preventDefault();
      if (e.key === 'Escape') { capture = null; return render(); }
      const c = comboOf(e);
      if (!c) return; // Ctrl·Alt·Shift만 누른 상태 → 다음 키를 기다린다
      for (const [id, name] of group(tab).actions) {
        if (id !== capture && keysOf(tab, id).includes(c)) {
          set(id, keysOf(tab, id).filter((k) => k !== c));
          toast(`‘${name}’에서 ${keyLabel(c)} 키를 뺐습니다`);
        }
      }
      if (!keysOf(tab, capture).includes(c)) set(capture, [...keysOf(tab, capture), c]);
      capture = null;
      render();
    });
    render();
    wrap.focus();
  });
}
