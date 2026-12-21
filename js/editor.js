import { db } from './db.js';
import { $, esc, debounce, toast, keepVisible } from './util.js';
import { MediaStore, kindOf } from './media.js';
import { createStage, newScene, THEMES, TRANSITIONS, MOTIONS, TYPES, sceneLink, setCustomThemes, getCustomThemes, DEFAULT_CAM, ENDINGS, upgradeVolumes, bgmGain, toGain, loadMasterPos, BGM_POS, VOL_CURVE } from './stage.js';
import { openThemeEditor } from './themes.js';
import { openPicker } from './picker.js';
import { sourceHelp } from './source.js';
import { bindKeys, paintHints, openKeySettings } from './keys.js';

const typeName = (t) => TYPES.find((x) => x[0] === t)?.[1] || t;

export async function mountEditor(root, id) {
  const story = await db.getStory(id);
  if (!story) throw new Error('이야기를 찾을 수 없습니다.');
  // 공유받은 이야기: 만든 사람이 편집을 허락하지 않았으면 둘러보기와 캠 위치 바꾸기만 된다
  const locked = !!story.locked;
  delete story.locked;
  // 예전 방식 음량 값을 귀에 맞춘 슬라이더 위치로 바꿔서 보여 준다(소리 크기는 그대로).
  // 여기서 바로 저장하지는 않는다: 열어 보기만 했는데 저장되면 공유받은 이야기가 '내가 고친 것'으로 바뀌어 원작자의 새 판을 못 받는다.
  // 무언가를 고쳐서 저장될 때 함께 저장된다. 저장 전에는 방송에서도 예전 값을 예전 방식으로 읽으므로 크기가 같다.
  if (!locked) upgradeVolumes(story);
  const media = await new MediaStore(id).load();
  setCustomThemes(await db.listThemes());
  document.title = `${story.title} — 편집 · 빵또스토리`;
  let sel = 0;
  const undo = [];
  const audio = new Audio();
  let playing = null;

  root.innerHTML = `
    <header class="bar">
      <a class="btn ghost" href="#/">← 목록</a>
      <input class="title-in" value="${esc(story.title)}" placeholder="이야기 제목" spellcheck="false">
      <label class="fld">테마 <select class="theme-in"></select></label>
      <button class="btn sm" data-act="mytheme">내 테마 만들기 <span data-key="mytheme"></span></button>
      <label class="chk"><input type="checkbox" class="counter-in" ${story.showCounter !== false ? 'checked' : ''}> 장면 번호</label>
      <label class="fld" title="마지막 장면에서 한 번 더 넘기면 나오는 연출입니다. 끝나면 방송 화면에서 완전히 사라집니다.">마무리 <select class="ending-in">${ENDINGS.map(([v, n]) => `<option value="${v}" ${v === (story.ending || 'tv') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="btn sm" data-act="playend" title="마무리 연출 미리보기">▶</button>
      <label class="chk" title="방송 화면에서 캠이 놓이는 자리를 미리보기에 표시합니다. 방송에는 나오지 않습니다."><input type="checkbox" class="cam-in" ${story.cam?.on ? 'checked' : ''}> 캠 위치</label>
      <label class="chk cam-avoid-l" title="자동으로 놓이는 글·이미지·자막을 캠 자리 밖으로 밀어 줍니다."><input type="checkbox" class="cam-avoid" ${story.cam?.avoid !== false ? 'checked' : ''}> 캠 피해서 배치</label>
      <span class="grow"></span>${locked ? '<span class="lockmark" title="만든 사람이 편집을 허락하지 않은 공유 이야기입니다. 장면을 둘러보고, 캠 위치만 내 방송에 맞게 바꿀 수 있습니다.">🔒 공유받은 이야기 · 캠 위치만 바꿀 수 있음</span>' : ''}<span class="status dim"></span>
      <button class="btn ghost" data-act="keys">단축키</button>
      <button class="btn" data-act="srchelp">방송 소스 주소</button>
      <button class="btn" data-act="library">자료함</button>
      <a class="btn primary" href="#/present/${id}">▶ 방송 진행</a>
    </header>
    <aside class="scenes">
      <div class="add-row">${TYPES.map(([v, n]) => `<button class="btn sm" data-add="${v}">+ ${n} <span data-key="add${v[0].toUpperCase() + v.slice(1)}"></span></button>`).join('')}</div>
      <ol class="sc-list"></ol>
      <p class="tip">이미지를 여기로 끌어다 놓으면 장면이 한꺼번에 만들어집니다. 복사한 이미지는 Ctrl+V.</p>
    </aside>
    <main class="canvas">
      <div class="pv-wrap"><div class="pv"></div></div>
      <p class="cam-warn" hidden>⚠ 캠 자리와 겹치는 내용이 있습니다. 끌어서 캠 밖으로 옮겨 주세요. (직접 옮긴 이미지·자막은 자동으로 피하지 않습니다)</p>
      <div class="texts">
        <label>자막 <span class="dim">화면에 표시</span><textarea data-f="caption" rows="2" placeholder="화면 아래에 보일 한 줄 (비워 두면 표시 안 함)"></textarea></label>
        <label>진행 메모 <span class="dim">나만 보임</span><textarea data-f="notes" rows="2" placeholder="이 장면에서 할 이야기, 대본, 주의할 점…"></textarea></label>
      </div>
    </main>
    <aside class="insp"></aside>`;

  const list = $('.sc-list', root), insp = $('.insp', root), status = $('.status', root);
  if (locked) {
    root.classList.add('locked');
    $('.title-in', root).readOnly = true;
    // 캠 위치 조작, 장면 둘러보기, 미리보기 재생, 화면 이동만 통과시키고 나머지 조작은 막는다
    const ALLOW = '.cam-in, .cam-avoid, .sc-list .sc, a[href], [data-act=keys], [data-act=srchelp], [data-act=playend], [data-act=playtr], [data-play], .pv-ov .h-cam';
    const say = debounce(() => toast('공유받은 이야기는 고칠 수 없습니다. 캠 위치만 바꿀 수 있어요.', 2600), 80);
    const guard = (e) => {
      const always = ['drop', 'dragstart', 'dragover', 'paste'].includes(e.type);
      if (!always && e.target.closest?.(ALLOW)) return;
      if (['input', 'change'].includes(e.type) && !e.target.closest?.('.insp, .texts, .bar, .scenes')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (['click', 'beforeinput', 'drop', 'paste'].includes(e.type)) say();
    };
    // 글 칸은 읽기만 되게: 포커스가 들어오는 순간 읽기 전용으로 만든다
    root.addEventListener('focusin', (e) => { const f = e.target; if (f.matches?.('input:not([type=checkbox]), textarea')) f.readOnly = true; if (f.matches?.('select')) f.disabled = true; }, true);
    for (const t of ['pointerdown', 'mousedown', 'click', 'beforeinput', 'input', 'change', 'drop', 'dragstart', 'dragover', 'paste', 'keydown']) {
      root.addEventListener(t, t === 'keydown' ? (e) => { if (e.target.closest?.('input:not([type=checkbox]), textarea, select')) guard(e); } : guard, true);
    }
  }
  const stage = createStage($('.pv', root), { media, preview: true });
  stage.setStory(story);

  function renderThemeSelect() {
    const opt = (v, n) => `<option value="${v}" ${v === story.theme ? 'selected' : ''}>${esc(n)}</option>`;
    const mine = getCustomThemes();
    const missing = story.theme?.startsWith('custom:') && !mine.some((t) => 'custom:' + t.id === story.theme);
    $('.theme-in', root).innerHTML = `<optgroup label="기본 테마">${THEMES.map(([v, n]) => opt(v, n)).join('')}</optgroup>`
      + (mine.length || missing ? `<optgroup label="내 테마">${mine.map((t) => opt('custom:' + t.id, t.name)).join('')}${missing ? opt(story.theme, '(지워진 테마)') : ''}</optgroup>` : '');
    $('[data-act=mytheme]', root).firstChild.textContent = story.theme?.startsWith('custom:') && !missing ? '내 테마 고치기 ' : '내 테마 만들기 ';
  }
  async function editTheme() {
    const cur = story.theme?.startsWith('custom:') ? story.theme.slice(7) : null;
    const r = await openThemeEditor({ story, media, index: sel, editId: cur });
    if (r?.startsWith('custom:')) story.theme = r;
    if (r?.startsWith('deleted:') && story.theme === 'custom:' + r.slice(8)) story.theme = 'projector';
    renderThemeSelect();
    stage.setStory(story);
    renderPreview();
    if (r) dirty(); // 방송 소스가 바뀐 테마를 다시 읽도록 이야기를 새로 저장
  }
  renderThemeSelect();
  let endT = null;
  function playEnd() {
    clearTimeout(endT);
    stage.power(true, { instant: true });
    stage.power(false);
    endT = setTimeout(() => stage.power(true), 2300);
  }
  const syncCam = () => { $('.cam-avoid-l', root).hidden = !story.cam?.on; };
  syncCam();
  const save = debounce(async () => { await db.putStory(story); status.textContent = '저장됨'; }, 350);
  const dirty = () => { status.textContent = '저장 중…'; save(); };
  const scene = () => story.scenes[sel];
  const snap = () => { undo.push(JSON.stringify({ scenes: story.scenes, sel })); if (undo.length > 40) undo.shift(); };
  const isUsed = (mid) => story.scenes.some((s) => s.media?.includes(mid) || s.bgm?.id === mid || s.sfx === mid);

  function cardHtml(sc, i) {
    const m = media.get(sc.media?.[0]);
    const lk = sceneLink(sc);
    const th = lk ? lk.thumb || '' : m ? media.thumb(m.id) : '';
    const text = sc.type === 'title' ? sc.title : sc.caption || sc.title;
    const b = [];
    if (sc.bgm?.mode === 'play' && sc.bgm.id) b.push(`<u class="bg">♪ ${esc(media.get(sc.bgm.id)?.name || 'BGM')}</u>`);
    if (sc.bgm?.mode === 'stop') b.push('<u class="bg">♪ 끔</u>');
    if (sc.sfx) b.push('<u>효과음</u>');
    if (sc.veil) b.push('<u>가림</u>');
    return `<li class="sc${i === sel ? ' on' : ''}" data-i="${i}" draggable="true">
      <span class="no">${i + 1}</span>
      <div class="th" ${th ? `style="background-image:url(${th})"` : ''}>${th ? '' : `<em>${typeName(sc.type)}</em>`}</div>
      <div class="tx"><b>${esc(text || typeName(sc.type))}</b><span class="badges">${b.join('')}</span></div></li>`;
  }
  function renderList() { list.innerHTML = story.scenes.map(cardHtml).join(''); }
  function renderCard() { const li = list.children[sel]; if (li) li.outerHTML = cardHtml(scene(), sel); }
  function renderPreview() { stage.show(sel, { instant: true, revealed: true }); refreshOverlay(); }

  // ---- 미리보기에서 직접 끌어 옮기기: 캠 자리 · 이미지 · 자막 ----
  const pv = $('.pv', root);
  const ov = document.createElement('div');
  ov.className = 'pv-ov';
  pv.appendChild(ov);
  const camWarn = $('.cam-warn', root);
  let targets = [];
  const scaleNow = () => stage.el.getBoundingClientRect().width / 1920 || 1;
  // 테마의 기울임·축소와 상관없이, 무대(1920x1080) 기준으로 놓인 자리
  function layoutBox(el) {
    let x = 0, y = 0, e = el;
    while (e && e !== stage.el) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }
  function refreshOverlay() {
    const sc = scene();
    const layer = stage.el.querySelector('.layers').lastElementChild;
    const camEl = stage.el.querySelector('.camzone');
    targets = [];
    const fr = layer?.querySelector('.frame, .split');
    if (fr) targets.push({ k: 'box', el: fr, grip: sc.type === 'split' ? 'free' : 'ratio', name: '이미지' });
    const cp = layer?.querySelector('.caption span');
    if (cp) targets.push({ k: 'cap', el: cp, name: '자막' });
    if (camEl) targets.push({ k: 'cam', el: camEl, grip: 'free', name: '캠' });
    const o = pv.getBoundingClientRect();
    ov.innerHTML = targets.map((t, i) => {
      const r = t.el.getBoundingClientRect();
      return `<div class="h h-${t.k}" data-i="${i}" title="${t.name}: 끌어서 옮기기" style="left:${r.left - o.left}px;top:${r.top - o.top}px;width:${r.width}px;height:${r.height}px">${t.grip ? '<i class="grip" title="끌어서 크기 바꾸기"></i>' : ''}</div>`;
    }).join('');
    // 캠 자리와 겹치는지 확인 (화면 가득 깔린 배경 이미지는 제외)
    let hit = false;
    if (camEl && layer) {
      const c = camEl.getBoundingClientRect();
      layer.querySelectorAll('.frame, .split, .caption span, .titlecard h1, .titlecard p, .textcard p, .label').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width && r.left < c.right - 2 && r.right > c.left + 2 && r.top < c.bottom - 2 && r.bottom > c.top + 2) hit = true;
      });
      camEl.classList.toggle('hit', hit);
    }
    camWarn.hidden = !hit;
  }
  const ovRo = new ResizeObserver(() => refreshOverlay());
  ovRo.observe(pv);
  document.fonts?.ready.then(() => { if (ov.isConnected) refreshOverlay(); });

  ov.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.h');
    if (!h || e.button !== 0) return;
    e.preventDefault();
    const t = targets[+h.dataset.i];
    const sc = scene();
    const resizing = e.target.classList.contains('grip');
    const s = scaleNow(), sx = e.clientX, sy = e.clientY;
    const lb = layoutBox(t.el);
    const b0 = t.k === 'cam' ? { ...story.cam } : t.k === 'box' ? (sc.box ? { ...sc.box } : lb) : (sc.capPos ? { ...sc.capPos } : { x: lb.x + lb.w / 2, y: lb.y + lb.h / 2 });
    const hr = { w: h.offsetWidth, h: h.offsetHeight };
    let next = null;
    ov.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s;
      if (Math.abs(dx) + Math.abs(dy) < 3 / s) return;
      if (resizing) {
        const w = Math.max(120, b0.w + dx);
        const hh = t.grip === 'ratio' ? (w * b0.h) / b0.w : Math.max(90, b0.h + dy);
        next = { ...b0, w, h: hh };
        h.style.width = (hr.w * w) / b0.w + 'px';
        h.style.height = (hr.h * hh) / b0.h + 'px';
      } else {
        next = { ...b0, x: b0.x + dx, y: b0.y + dy };
        h.style.translate = `${dx * s}px ${dy * s}px`;
        t.el.style.translate = `${dx}px ${dy}px`;
      }
      h.classList.add('drag');
    };
    const up = () => {
      ov.removeEventListener('pointermove', move);
      ov.removeEventListener('pointerup', up);
      ov.removeEventListener('pointercancel', up);
      if (!next) return;
      const r = (v) => Math.round(v);
      if (t.k === 'cam') {
        const w = Math.min(1920, next.w), hh = Math.min(1080, next.h);
        story.cam = { ...story.cam, x: r(Math.max(0, Math.min(1920 - w, next.x))), y: r(Math.max(0, Math.min(1080 - hh, next.y))), w: r(w), h: r(hh) };
      } else {
        snap();
        if (t.k === 'box') sc.box = { x: r(Math.max(80 - next.w, Math.min(1840, next.x))), y: r(Math.max(80 - next.h, Math.min(1000, next.y))), w: r(next.w), h: r(next.h) };
        else sc.capPos = { x: r(Math.max(40, Math.min(1880, next.x))), y: r(Math.max(30, Math.min(1050, next.y))) };
      }
      dirty();
      renderInsp();
      renderPreview();
    };
    ov.addEventListener('pointermove', move);
    ov.addEventListener('pointerup', up);
    ov.addEventListener('pointercancel', up);
  });

  function renderInsp() {
    const sc = scene();
    const seg = (f, opts, val) => `<div class="seg">${opts.map(([v, n]) => `<button data-set="${f}" data-v="${v}" class="${v === val ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    const select = (f, opts, val) => `<select data-f="${f}">${opts.map(([v, n]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const slot = (i, kind) => {
      const m = media.get(sc.media?.[i]);
      return `<div class="slot${m ? '' : ' empty'}" data-slot="${i}" data-kind="${kind}" ${m ? `style="background-image:url(${media.thumb(m.id)})"` : ''}>${m
        ? `<span class="nm">${esc(m.name)}</span><button class="x" data-clear="${i}" title="비우기">×</button>`
        : `<span>+ ${kind === 'video' ? '영상' : '이미지'}</span>`}</div>`;
    };
    const aslot = (key, mid) => {
      const m = media.get(mid);
      return `<div class="aslot"><button class="btn grow" data-pick-audio="${key}">${m ? '♪ ' + esc(m.name) : '소리 고르기…'}</button>${m ? `<button class="btn ghost" data-play="${m.id}">${playing === m.id ? '■' : '▶'}</button>` : ''}${m && key === 'sfx' ? '<button class="btn ghost" data-clear-sfx>×</button>' : ''}</div>`;
    };
    const visual = ['image', 'split', 'video'].includes(sc.type);
    let h = `<section><h4>장면 ${sel + 1} <span class="dim">/ ${story.scenes.length}</span></h4>${seg('type', TYPES, sc.type)}</section>`;
    if (sc.type === 'image') h += `<section><h4>이미지</h4><div class="slots">${slot(0, 'image')}</div></section>`;
    if (sc.type === 'video') h += `<section><h4>영상</h4><div class="slots">${slot(0, 'video')}</div>
      <p class="dim small linkhead">또는 영상 링크 <span>(유튜브 · 영상 파일 주소)</span></p>
      <input type="text" data-f="link" value="${esc(sc.link || '')}" placeholder="https://www.youtube.com/watch?v=…" spellcheck="false">
      <p class="small linkstate"></p>
      <div class="frow"><span>시작</span><input type="number" data-f="linkStart" min="0" step="1" value="${sc.linkStart || ''}" placeholder="0"><span class="dim" style="width:auto">초부터</span></div>
      <label class="chk"><input type="checkbox" data-f="loop" ${sc.loop ? 'checked' : ''}> 반복 재생</label></section>`;
    if (sc.type === 'split') h += `<section><h4>이미지 <span class="dim">2~3장</span></h4><div class="slots three">${[0, 1, 2].map((i) => (i <= (sc.media?.length || 0) ? slot(i, 'image') : '')).join('')}</div></section>`;
    h += `<section><h4>${sc.type === 'title' ? '제목' : '소제목 <span class="dim">선택</span>'}</h4><input type="text" data-f="title" value="${esc(sc.title)}" placeholder="${sc.type === 'title' ? '큰 제목' : '예: 1987년 겨울'}">
      ${sc.type === 'title' || sc.type === 'text' ? '<p class="dim small">본문은 가운데 ‘자막’ 칸에 적어 주세요.</p>' : ''}</section>`;
    h += `<section><h4>연출</h4>`;
    if (sc.type === 'image' || sc.type === 'video') h += `<div class="frow"><span>맞춤</span>${seg('fit', [['contain', '액자'], ['cover', '화면 가득']], sc.fit)}</div>`;
    if (sc.type === 'image' || sc.type === 'split') h += `<div class="frow"><span>움직임</span>${select('motion', MOTIONS, sc.motion)}</div>`;
    h += `<div class="frow"><span>등장</span>${select('transition', TRANSITIONS, sc.transition)}<button class="btn sm" data-act="playtr" title="등장 연출 미리보기">▶</button></div>`;
    if (visual) h += `<label class="chk"><input type="checkbox" data-f="veil" ${sc.veil ? 'checked' : ''}> 가려 두었다가 공개 <span class="dim">한 번 더 넘기면 드러남</span></label>`;
    if (visual) {
      h += `<p class="dim small">위치: 미리보기에서 이미지·자막을 끌어서 옮기고, 이미지 모서리의 점을 끌어 크기를 바꿉니다.</p>`;
      if (sc.box || sc.capPos) h += `<div class="frow"><span></span>${sc.box ? '<button class="btn sm" data-act="boxauto">이미지 제자리로</button>' : ''}${sc.capPos ? '<button class="btn sm" data-act="capauto">자막 제자리로</button>' : ''}</div>`;
    }
    h += `</section><section><h4>배경음</h4>${seg('bgm.mode', [['keep', '이어가기'], ['play', '바꾸기'], ['stop', '끄기']], sc.bgm.mode)}`;
    if (sc.bgm.mode === 'play') h += `${aslot('bgm', sc.bgm.id)}<div class="frow"><span>음량</span><input type="range" min="0" max="1" step="0.01" data-f="bgm.volume" value="${sc.bgm.volume ?? (story.volCurve === VOL_CURVE ? BGM_POS : 0.6)}"></div>`;
    if (sc.bgm.mode === 'keep') { // 이어가는 배경음의 음량은 그 배경음을 처음 튼 장면에서 바꾼다
      let from = -1;
      for (let i = sel - 1; i >= 0; i--) { const b = story.scenes[i].bgm; if (b?.mode === 'stop') break; if (b?.mode === 'play' && b.id) { from = i; break; } }
      h += from >= 0
        ? `<p class="dim small">장면 ${from + 1}의 배경음(♪ ${esc(media.get(story.scenes[from].bgm.id)?.name || '')})을 이어서 틉니다. 음량은 <a href="#" data-goto="${from}">장면 ${from + 1}</a>에서 바꿀 수 있어요.</p>`
        : '<p class="dim small">이어서 틀 배경음이 없습니다. ‘바꾸기’를 눌러 배경음을 골라 주세요.</p>';
    }
    h += `</section><section><h4>효과음 <span class="dim">장면이 나올 때 한 번</span></h4>${aslot('sfx', sc.sfx)}</section>
      <section class="ops"><button class="btn sm" data-act="dup">장면 복제</button><button class="btn sm danger" data-act="del">장면 삭제</button></section>`;
    insp.innerHTML = h;
    linkState();
  }

  // 넣은 링크를 어떻게 알아봤는지 알려 준다
  function linkState() {
    const el = root.querySelector('.linkstate');
    if (!el) return;
    const sc = scene(), lk = sceneLink(sc);
    el.className = 'small linkstate ' + (!sc.link ? '' : lk && lk.kind !== 'page' ? 'ok' : 'bad');
    el.textContent = !sc.link ? '링크를 넣으면 올린 파일 대신 링크의 영상이 나옵니다. 영상과 소리는 방송 화면에서만 재생됩니다.'
      : !lk ? '주소를 알아볼 수 없습니다. https:// 로 시작하는 주소를 넣어 주세요.'
      : lk.kind === 'page' ? '영상 주소로 알아보지 못해 페이지를 그대로 끼워 넣습니다. 사이트에 따라 방송 화면에 안 나올 수 있습니다.'
      : `${lk.name} 영상으로 알아봤습니다. 방송 화면에서 영상만 재생됩니다.`;
  }
  function renderTexts() {
    root.querySelectorAll('.texts [data-f]').forEach((t) => { t.value = scene()[t.dataset.f] || ''; });
  }
  function select(i) {
    sel = Math.max(0, Math.min(story.scenes.length - 1, i));
    renderList(); renderInsp(); renderTexts(); renderPreview();
    keepVisible(list.children[sel]);
  }
  function all() { renderList(); renderInsp(); renderTexts(); renderPreview(); }

  function setField(path, val) {
    const sc = scene();
    if (path.startsWith('bgm.')) sc.bgm[path.slice(4)] = val;
    else sc[path] = val;
    if (path === 'link') sc.link = String(val).trim();
    if (path === 'linkStart') sc.linkStart = Math.max(0, +val || 0);
    if (path === 'type') sc.media = (sc.media || []).filter((mid) => media.get(mid)?.kind === (val === 'video' ? 'video' : 'image'));
    dirty();
  }

  function addScenes(scenes, at = sel + 1) {
    snap();
    story.scenes.splice(at, 0, ...scenes);
    dirty();
    select(at + scenes.length - 1);
  }
  function removeScene() {
    if (story.scenes.length <= 1) return toast('장면이 하나는 있어야 합니다');
    snap();
    story.scenes.splice(sel, 1);
    dirty();
    select(Math.min(sel, story.scenes.length - 1));
    toast('장면을 지웠습니다 (Ctrl+Z로 되돌리기)');
  }

  // 파일을 올려 장면으로 만들거나 현재 장면에 넣는다
  async function ingest(files, mode, at) {
    const made = [];
    let aud = 0;
    for (const f of files) {
      if (!kindOf(f)) { toast('지원하지 않는 파일: ' + f.name); continue; }
      let m;
      try { m = await media.add(f); } catch (e) { toast(e.message, 3500); continue; }
      if (m.kind === 'audio') {
        aud++;
        if (mode === 'scene') { scene().bgm = { mode: 'play', id: m.id, volume: scene().bgm?.volume ?? BGM_POS }; toast('이 장면의 배경음으로 지정했습니다'); }
        continue;
      }
      if (mode === 'scene') {
        const sc = scene();
        if (m.kind === 'video') { sc.type = 'video'; sc.media = [m.id]; sc.link = ''; }
        else if (sc.type === 'split' && sc.media.length < 3) sc.media.push(m.id);
        else if (sc.type === 'image' || sc.type === 'split') sc.media = sc.type === 'split' ? [...sc.media.slice(0, 2), m.id] : [m.id];
        else made.push(newScene('image', { media: [m.id] }));
      } else made.push(newScene(m.kind === 'video' ? 'video' : 'image', { media: [m.id] }));
    }
    if (made.length) addScenes(made, at ?? sel + 1);
    else { dirty(); all(); }
    if (aud && mode !== 'scene') toast(`소리 ${aud}개를 자료함에 넣었습니다`);
  }

  // ---- 이벤트 ----
  root.addEventListener('click', async (e) => {
    const t = e.target;
    const li = t.closest('.sc');
    if (li && list.contains(li)) return select(+li.dataset.i);
    if (t.dataset.add) return addScenes([newScene(t.dataset.add)]);
    if (t.dataset.set) { setField(t.dataset.set, t.dataset.v); return all(); }
    if (t.dataset.clear !== undefined) { e.stopPropagation(); scene().media.splice(+t.dataset.clear, 1); dirty(); return all(); }
    if (t.dataset.clearSfx !== undefined) { scene().sfx = null; dirty(); return all(); }
    if (t.dataset.goto !== undefined) { e.preventDefault(); return select(+t.dataset.goto); }
    if (t.dataset.play) {
      const mid = t.dataset.play;
      if (playing === mid) { audio.pause(); playing = null; }
      else { audio.src = media.url(mid); playing = mid; audio.volume = previewVol(); audio.play(); audio.onended = () => { playing = null; renderInsp(); }; }
      return renderInsp();
    }
    if (t.dataset.pickAudio) {
      const mid = await openPicker(media, 'audio', { isUsed, onDelete: dropRefs });
      if (mid) { if (t.dataset.pickAudio === 'bgm') scene().bgm.id = mid; else scene().sfx = mid; dirty(); }
      return all();
    }
    const slot = t.closest('.slot');
    if (slot) {
      const mid = await openPicker(media, slot.dataset.kind, { isUsed, onDelete: dropRefs });
      if (mid) { const sc = scene(); sc.media[Math.min(+slot.dataset.slot, sc.media.length)] = mid; if (sc.type === 'video') sc.link = ''; dirty(); }
      return all();
    }
    const act = t.dataset.act;
    if (act === 'srchelp') sourceHelp();
    if (act === 'library') openLibrary();
    if (act === 'keys') editKeys();
    if (act === 'mytheme') editTheme();
    if (act === 'playtr') stage.show(sel, { play: true, revealed: true });
    if (act === 'boxauto') { snap(); delete scene().box; dirty(); all(); }
    if (act === 'capauto') { snap(); delete scene().capPos; dirty(); all(); }
    if (act === 'playend') playEnd();
    if (act === 'dup') dupScene();
    if (act === 'del') removeScene();
  });
  // 미리듣기 음량 = 방송에서 나갈 음량과 같게: 배경음이면 이 장면의 '음량' × 진행 화면의 '전체 음량'
  function previewVol() {
    const master = toGain(loadMasterPos());
    const b = scene()?.bgm;
    const v = b?.mode === 'play' && b.id === playing ? bgmGain(story, b.volume) : 1;
    return Math.max(0, Math.min(1, v * master));
  }
  function dropRefs(mid) {
    for (const s of story.scenes) {
      s.media = (s.media || []).filter((x) => x !== mid);
      if (s.bgm?.id === mid) s.bgm.id = null;
      if (s.sfx === mid) s.sfx = null;
    }
    dirty();
  }

  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.classList.contains('title-in')) { story.title = t.value || '제목 없음'; return dirty(); }
    if (t.classList.contains('theme-in')) { story.theme = t.value; stage.setStory(story); renderThemeSelect(); renderPreview(); return dirty(); }
    if (t.classList.contains('cam-in')) { story.cam = { ...DEFAULT_CAM, ...(story.cam || {}), on: t.checked }; syncCam(); renderPreview(); return dirty(); }
    if (t.classList.contains('cam-avoid')) { story.cam = { ...DEFAULT_CAM, ...(story.cam || {}), avoid: t.checked }; renderPreview(); return dirty(); }
    if (t.classList.contains('ending-in')) { story.ending = t.value; playEnd(); return dirty(); }
    if (t.classList.contains('counter-in')) { story.showCounter = t.checked; renderPreview(); return dirty(); }
    const f = t.dataset.f;
    if (!f) return;
    setField(f, t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value);
    if (f === 'bgm.volume' && playing) audio.volume = previewVol(); // 듣는 중에 음량을 움직이면 바로 들리게
    renderCard();
    if (f === 'link') linkState();
    if (f !== 'notes' && f !== 'bgm.volume') renderPreview();
  });

  // 장면 순서 바꾸기 + 파일 끌어다 놓기
  let dragFrom = null;
  list.addEventListener('dragstart', (e) => { const li = e.target.closest('.sc'); if (li) { dragFrom = +li.dataset.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'scene'); } });
  const clearMarks = () => list.querySelectorAll('.drop-a,.drop-b').forEach((x) => x.classList.remove('drop-a', 'drop-b'));
  const dropIndex = (e) => {
    const li = e.target.closest?.('.sc');
    if (!li) return story.scenes.length;
    const r = li.getBoundingClientRect();
    return +li.dataset.i + (e.clientY > r.top + r.height / 2 ? 1 : 0);
  };
  const scenesEl = $('.scenes', root);
  scenesEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    clearMarks();
    const i = dropIndex(e);
    const li = list.children[Math.min(i, story.scenes.length - 1)];
    li?.classList.add(i >= story.scenes.length ? 'drop-b' : 'drop-a');
  });
  scenesEl.addEventListener('dragleave', (e) => { if (!scenesEl.contains(e.relatedTarget)) clearMarks(); });
  scenesEl.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    clearMarks();
    let to = dropIndex(e);
    if (e.dataTransfer.files.length) { dragFrom = null; return ingest([...e.dataTransfer.files], 'new', to); }
    if (dragFrom === null) return;
    snap();
    const [mv] = story.scenes.splice(dragFrom, 1);
    if (to > dragFrom) to--;
    story.scenes.splice(to, 0, mv);
    dragFrom = null;
    dirty();
    select(to);
  });
  list.addEventListener('dragend', () => { dragFrom = null; clearMarks(); });
  const onDragOver = (e) => e.preventDefault();
  const onDrop = (e) => { e.preventDefault(); if (e.dataTransfer.files.length) ingest([...e.dataTransfer.files], 'scene'); };
  root.addEventListener('dragover', onDragOver);
  root.addEventListener('drop', onDrop);

  const onPaste = (e) => {
    if (locked) return;
    if (document.querySelector('.modal')) return;
    const files = [...(e.clipboardData?.files || [])].filter((f) => kindOf(f));
    if (!files.length) return;
    e.preventDefault();
    const sc = scene();
    ingest(files, sc.type === 'image' && !sc.media.length && files.length === 1 ? 'scene' : 'new');
  };
  function undoLast() {
    const s = undo.pop();
    if (!s) return toast('되돌릴 것이 없습니다');
    const o = JSON.parse(s);
    story.scenes = o.scenes;
    dirty();
    select(o.sel);
  }
  const dupScene = () => addScenes([{ ...JSON.parse(JSON.stringify(scene())), id: newScene().id }]);
  const openLibrary = async () => { await openPicker(media, null, { isUsed, onDelete: dropRefs }); all(); };
  const editKeys = () => openKeySettings('edit').then(() => paintHints(root, 'edit'));
  const no = () => toast('공유받은 이야기는 고칠 수 없습니다. 캠 위치만 바꿀 수 있어요.', 2600);
  const may = (fn) => (locked ? no : fn);
  const unbind = bindKeys('edit', {
    up: () => select(sel - 1), down: () => select(sel + 1),
    addImage: may(() => addScenes([newScene('image')])), addSplit: may(() => addScenes([newScene('split')])), addVideo: may(() => addScenes([newScene('video')])),
    addTitle: may(() => addScenes([newScene('title')])), addText: may(() => addScenes([newScene('text')])),
    dup: may(dupScene), del: may(removeScene), undo: may(undoLast), mytheme: may(editTheme), library: may(openLibrary), source: sourceHelp, keys: editKeys,
    present: () => { location.hash = '#/present/' + id; }, back: () => { location.hash = '#/'; },
  });
  paintHints(root, 'edit');
  document.addEventListener('paste', onPaste);

  all();
  return async () => {
    document.removeEventListener('paste', onPaste);
    unbind();
    audio.pause();
    await save.flush();
    ovRo.disconnect();
    clearTimeout(endT);
    stage.destroy();
    media.dispose();
  };
}
