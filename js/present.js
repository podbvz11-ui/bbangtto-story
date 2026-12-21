// 방송 진행 화면: 스트리머만 보는 조종석. 실제 화면과 소리는 방송 소스(브라우저 소스)에서 나간다.
import { db } from './db.js';
import { $, esc, fmtClock, toast, keepVisible } from './util.js';
import { MediaStore } from './media.js';
import { createStage, effectiveBgm, TYPES, EFFECTS, sceneLink, setCustomThemes, toGain, loadMasterPos } from './stage.js';
import { connect } from './link.js';
import { sourceHelp } from './source.js';
import { bindKeys, paintHints, hint, openKeySettings } from './keys.js';

export async function mountPresent(root, id) {
  const story = await db.getStory(id);
  if (!story) throw new Error('이야기를 찾을 수 없습니다.');
  const media = await new MediaStore(id).load();
  setCustomThemes(await db.listThemes());
  document.title = `${story.title} — 진행 · 빵또스토리`;
  const N = story.scenes.length;
  let index = 0, revealed = false, black = false, bgmPaused = false, off = false, vpause = false, vstat = null;
  let fxSound = localStorage.getItem('bbangtto.fxSound') !== '0';
  let master = loadMasterPos(); // 슬라이더 위치(귀에 맞춘 방식). 실제 소리 크기는 toGain(master)
  let t0 = null, stages = 0, remoteStages = 0;

  root.innerHTML = `
    <header class="bar">
      <a class="btn ghost" href="#/edit/${id}">← 편집</a>
      <b class="ptitle">${esc(story.title)}</b>
      <span class="grow"></span>
      <span class="clock" title="클릭하면 0으로">00:00</span>
      <span class="link dim"></span>
      <button class="btn ghost" data-act="keys">단축키</button>
      <button class="btn" data-act="black">암전 <span data-key="black"></span></button>
      <button class="btn primary" data-act="source">방송 소스 연결</button>
    </header>
    <aside class="plist"><ol></ol></aside>
    <main class="pmain">
      <div class="now"><div class="tag">지금 방송에 나가는 화면</div><div class="pv pv-now"></div></div>
      <div class="vctl" hidden>
        <span class="tag">영상</span>
        <button class="btn sm" data-act="vstart" title="처음부터"><span data-key="vstart"></span>⏮ 처음</button>
        <button class="btn sm" data-act="vback"><span data-key="vback"></span>↺ 10초</button>
        <button class="btn primary vplay" data-act="vplay"><span data-key="vplay"></span><b>❚❚ 일시정지</b></button>
        <button class="btn sm" data-act="vfwd"><span data-key="vfwd"></span>10초 ↻</button>
        <span class="vtime dim"></span>
        <div class="vbar"><i></i></div>
      </div>
      <div class="ctl">
        <button class="btn big" data-act="prev">◀ 이전 <span data-key="prev"></span></button>
        <div class="pos"></div>
        <button class="btn big primary" data-act="next">다음 ▶ <span data-key="next"></span></button>
      </div>
      <div class="nsplit" title="위아래로 끌어서 메모 칸 크기 바꾸기"></div>
      <div class="nbar"><span class="tag">진행 메모</span><span class="dim small">위 경계선을 끌면 칸 크기가 바뀝니다</span><span class="grow"></span>
        <button class="btn sm" data-n="small" title="글자 작게">가−</button><button class="btn sm" data-n="big" title="글자 크게">가+</button><button class="btn sm" data-n="toggle"></button></div>
      <div class="notes"></div>
    </main>
    <aside class="pside">
      <div class="next"><div class="tag">다음 장면</div><div class="pv pv-next"></div><p class="nextcap dim"></p></div>
      <section class="snd fxs">
        <h4>특수 연출 <span class="dim">누르면 방송 화면에 바로</span></h4>
        <div class="pad fxpad">
          <button class="btn sm" data-act="tv"><span data-key="tv"></span><b class="tvlabel">📺 화면 끄기</b></button>
          ${EFFECTS.map(([k, n]) => `<button class="btn sm" data-fx="${k}"><span data-key="fx_${k}"></span>${n}</button>`).join('')}
        </div>
        <label class="chk"><input type="checkbox" class="fxsound" ${fxSound ? 'checked' : ''}> 연출 효과음 <span class="dim">지지직·쿵·TV 소리</span></label>
      </section>
      <section class="snd">
        <h4>소리 <span class="dim">방송 소스에서 재생</span></h4>
        <div class="bgmnow"></div>
        <div class="frow"><span>전체 음량</span><input type="range" class="master" min="0" max="1" step="0.02" value="${master}"></div>
        <h4>효과음 패드 <span class="dim">누르면 바로 재생</span></h4>
        <div class="pad"></div>
      </section>
      <p class="keys dim">모든 버튼은 키보드로도 누를 수 있습니다. 상단 <b>단축키</b>에서 키를 바꿀 수 있어요.</p>
    </aside>`;

  const ol = $('.plist ol', root), notes = $('.notes', root), pos = $('.pos', root);
  const now = createStage($('.pv-now', root), { media, preview: true });
  const nxt = createStage($('.pv-next', root), { media, preview: true });
  now.setStory(story); nxt.setStory(story);

  // ---- 진행 메모 칸: 크기와 글자 크기를 바꿀 수 있고, 다음에 열어도 그대로 ----
  const NKEY = 'bbangtto.notes';
  let nset = { frac: 0.4, fs: 20 };
  try { nset = { ...nset, ...JSON.parse(localStorage.getItem(NKEY) || '{}') }; } catch { /* 기본값 사용 */ }
  const pmain = $('.pmain', root);
  function applyNotes(save = true) {
    nset.frac = Math.max(0.14, Math.min(0.75, nset.frac));
    nset.fs = Math.max(14, Math.min(36, nset.fs));
    notes.style.height = (nset.frac * 100).toFixed(1) + '%';
    notes.style.fontSize = nset.fs + 'px';
    $('[data-n=toggle]', root).textContent = nset.frac >= 0.5 ? '메모 칸 보통으로' : '메모 칸 크게';
    if (save) localStorage.setItem(NKEY, JSON.stringify(nset));
  }
  applyNotes(false);
  $('.nbar', root).addEventListener('click', (e) => {
    const k = e.target.dataset.n;
    if (!k) return;
    if (k === 'small') nset.fs -= 2;
    if (k === 'big') nset.fs += 2;
    if (k === 'toggle') nset.frac = nset.frac >= 0.5 ? 0.4 : 0.62;
    applyNotes();
  });
  const nsplit = $('.nsplit', root);
  nsplit.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    nsplit.setPointerCapture(e.pointerId);
    const r = pmain.getBoundingClientRect(), y0 = e.clientY, f0 = nset.frac;
    const move = (ev) => { nset.frac = f0 - (ev.clientY - y0) / r.height; applyNotes(false); };
    const up = () => { nsplit.removeEventListener('pointermove', move); nsplit.removeEventListener('pointerup', up); applyNotes(); };
    nsplit.addEventListener('pointermove', move);
    nsplit.addEventListener('pointerup', up);
  });

  const typeName = (t) => TYPES.find((x) => x[0] === t)?.[1] || t;
  ol.innerHTML = story.scenes.map((sc, i) => {
    const lk = sceneLink(sc);
    const th = lk ? lk.thumb || '' : sc.media?.[0] ? media.thumb(sc.media[0]) : '';
    const text = sc.type === 'title' ? sc.title : sc.caption || sc.title;
    return `<li data-i="${i}"><span class="no">${i + 1}</span><div class="th" ${th ? `style="background-image:url(${th})"` : ''}></div><b>${esc(text || typeName(sc.type))}</b></li>`;
  }).join('');
  const audios = media.list('audio');
  $('.pad:not(.fxpad)', root).innerHTML = audios.length
    ? audios.map((m, i) => `<button class="btn sm" data-sfx="${m.id}">${i < 9 ? `<span data-key="pad${i + 1}"></span>` : ''}${esc(m.name.replace(/\.[^.]+$/, ''))}</button>`).join('')
    : '<span class="dim small">자료함에 올린 소리가 여기에 나타납니다.</span>';

  // 접속하면 서버가 마지막 진행 상태를 먼저 알려 준다 → 새로고침해도 하던 장면에서 이어 간다
  let ready = false, resume = null;
  const link = connect('console', (m) => {
    if (m.t === 'state' && !ready && !m.idle && m.storyId === id) resume = m;
    if (m.t === 'vstat') { if (m.index === index) { vstat = m; renderVideo(); } return; }
    if (m.t === 'presence') {
      stages = m.stages;
      remoteStages = m.remote || 0;
      renderLink();
      renderVideo();
      if (!ready) {
        ready = true;
        if (resume && resume.index < N) { index = resume.index; revealed = resume.revealed; black = resume.black; off = !!resume.off; bgmPaused = !!resume.bgmPaused; vpause = !!resume.vpause; t0 = Date.now(); render(); }
      }
      send();
    }
  });
  const send = () => ready && link.send({ t: 'state', storyId: id, rev: story.updatedAt, index, revealed, black, bgmPaused, master, mg: toGain(master), off, fxSound, vpause });

  function renderLink() {
    const el = $('.link', root);
    el.textContent = stages ? `● 방송 소스 연결됨${stages > 1 ? ' ×' + stages : ''}${remoteStages ? ` (공유 ${remoteStages})` : ''}` : '○ 방송 소스 없음';
    el.classList.toggle('ok', stages > 0);
  }
  function renderBgm() {
    const m = media.get(effectiveBgm(story, index)?.id);
    $('.bgmnow', root).innerHTML = m
      ? `<button class="btn ghost" data-act="bgm">${bgmPaused ? '▶' : '❚❚'}</button><span class="nm">♪ ${esc(m.name)}</span>${bgmPaused ? '<span class="dim">멈춤</span>' : ''}`
      : '<span class="dim">♪ 배경음 없음</span>';
  }
  // 영상 장면: 재생·일시정지·처음부터·앞뒤로 (방송 소스가 알려 주는 재생 위치를 함께 보여 준다)
  const isVideo = (sc) => !!sceneLink(sc) || (sc.media || []).some((mid) => media.get(mid)?.kind === 'video');
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function renderVideo() {
    const box = $('.vctl', root), sc = story.scenes[index];
    box.hidden = !isVideo(sc);
    if (box.hidden) return;
    const page = sceneLink(sc)?.kind === 'page';
    const st = vstat && vstat.index === index ? vstat : null;
    const ended = st?.ended && !vpause;
    $('.vplay b', root).textContent = vpause || ended ? (ended ? '▶ 다시 재생' : '▶ 재생') : '❚❚ 일시정지';
    $('.vplay', root).classList.toggle('on', vpause);
    box.querySelectorAll('[data-act=vback],[data-act=vfwd]').forEach((b) => { b.disabled = page; });
    const known = st && st.dur > 0;
    $('.vtime', root).textContent = page ? '일반 페이지 링크 — 멈추면 다음 재생 때 처음부터 다시 열립니다'
      : !stages ? '방송 소스가 연결되면 재생 위치가 보입니다'
      : known ? `${mmss(st.at)} / ${mmss(st.dur)}${vpause ? ' · 멈춤' : ended ? ' · 끝' : ''}` : vpause ? '멈춤' : '재생 중';
    $('.vbar', root).style.visibility = known ? '' : 'hidden';
    if (known) $('.vbar i', root).style.width = Math.min(100, (st.at / st.dur) * 100).toFixed(1) + '%';
  }
  function toggleVideo() {
    if (!isVideo(story.scenes[index])) return;
    if (vstat?.index === index && vstat.ended && !vpause) { vseek('start'); return; }
    vpause = !vpause;
    renderVideo(); send();
  }
  function vseek(how, sec = 0) {
    if (!isVideo(story.scenes[index])) return;
    link.send({ t: 'vseek', how, sec });
    if (how === 'start' && vstat) { vstat = { ...vstat, at: 0, ended: false }; renderVideo(); }
  }

  function render() {
    const sc = story.scenes[index];
    now.show(index, { instant: true, revealed });
    now.blackout(black);
    now.power(!off, { instant: true });
    $('.tvlabel', root).textContent = off ? '📺 화면 켜기' : '📺 화면 끄기';
    $('[data-act=tv]', root).classList.toggle('on', off);
    $('.pv-next', root).style.visibility = index + 1 < N ? '' : 'hidden';
    if (index + 1 < N) nxt.show(index + 1, { instant: true, revealed: true });
    $('.nextcap', root).textContent = index + 1 < N ? story.scenes[index + 1].caption || '' : '마지막 장면입니다';
    ol.querySelectorAll('li').forEach((li, i) => li.classList.toggle('on', i === index));
    keepVisible(ol.children[index]);
    pos.innerHTML = `<b>${index + 1}</b> / ${N}${off ? '<em>끝 — 방송 화면에서 사라짐 · ‘이전’이나 ‘화면 켜기’로 복귀</em>' : sc.veil && !revealed ? '<em>가려짐 — 한 번 더 누르면 공개</em>' : index === N - 1 ? '<em>마지막 — 한 번 더 누르면 마무리 연출과 함께 끝</em>' : ''}`;
    // 문단마다 띄워서 읽기 쉽게, ★로 시작하는 지시문은 색을 달리한다
    const nid = story.scenes[index].id;
    notes.innerHTML = sc.notes?.trim()
      ? sc.notes.split('\n').filter((l) => l.trim()).map((l) => `<p class="${/^\(/.test(l.trim()) ? 'cue' : ''}">${esc(l)}</p>`).join('')
      : '<span class="dim">진행 메모 없음</span>';
    if (notes.dataset.sid !== nid) { notes.scrollTop = 0; notes.dataset.sid = nid; }
    $('[data-act=black]', root).classList.toggle('on', black);
    renderBgm();
    renderVideo();
  }

  function go(i, { reveal = false, first = false } = {}) {
    i = Math.max(0, Math.min(N - 1, i));
    if (!first && i !== index) t0 ??= Date.now();
    if (i !== index) { vpause = false; vstat = null; }
    index = i;
    off = false;
    revealed = reveal || !story.scenes[i].veil;
    render();
    send();
  }
  function next() {
    if (off) return;
    if (story.scenes[index].veil && !revealed) { revealed = true; t0 ??= Date.now(); render(); return send(); }
    if (index < N - 1) go(index + 1);
    else toggleTv();
  }
  function prev() {
    if (off) return toggleTv();
    if (index > 0) go(index - 1, { reveal: true });
  }
  function toggleTv() { off = !off; render(); send(); }
  function fire(name) { link.send({ t: 'fx', name }); now.fx(name, { sound: false }); }
  function toggleBlack() { black = !black; render(); send(); }
  function toggleBgm() { bgmPaused = !bgmPaused; renderBgm(); send(); }

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-sfx],[data-fx],li[data-i],.clock');
    if (!t) return;
    if (t.dataset.fx) { t.blur(); return fire(t.dataset.fx); }
    if (t.dataset.sfx) return link.send({ t: 'sfx', storyId: id, id: t.dataset.sfx });
    if (t.dataset.i) return go(+t.dataset.i);
    if (t.classList.contains('clock')) { t0 = Date.now(); return; }
    t.blur?.();
    ({ next, prev, black: toggleBlack, bgm: toggleBgm, source: sourceHelp, keys: editKeys, tv: toggleTv, ...vacts }[t.dataset.act])?.();
  });
  const vacts = { vplay: toggleVideo, vstart: () => vseek('start'), vback: () => vseek('rel', -10), vfwd: () => vseek('rel', 10) };
  const editKeys = () => openKeySettings('present').then(() => paintHints(root, 'present'));
  const sfxPad = (i) => audios[i] && link.send({ t: 'sfx', storyId: id, id: audios[i].id });
  const setMaster = (v) => {
    master = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
    $('.master', root).value = master;
    localStorage.setItem('bbangtto.master', master);
    clearTimeout(mt);
    mt = setTimeout(send, 60);
  };
  let mt;
  $('.master', root).addEventListener('input', (e) => setMaster(+e.target.value));
  $('.master', root).addEventListener('change', (e) => e.target.blur());
  $('.fxsound', root).addEventListener('change', (e) => { fxSound = e.target.checked; localStorage.setItem('bbangtto.fxSound', fxSound ? '1' : '0'); e.target.blur(); send(); });

  const handlers = {
    next, prev, first: () => go(0), last: () => go(N - 1), black: toggleBlack, bgm: toggleBgm,
    volUp: () => setMaster(master + 0.05), volDown: () => setMaster(master - 0.05),
    clock: () => { t0 = Date.now(); }, source: sourceHelp, keys: editKeys, back: () => { location.hash = '#/edit/' + id; },
  };
  handlers.tv = toggleTv;
  Object.assign(handlers, vacts);
  for (const [k] of EFFECTS) handlers['fx_' + k] = () => fire(k);
  for (let i = 0; i < 9; i++) handlers['pad' + (i + 1)] = () => sfxPad(i);
  const unbind = bindKeys('present', handlers);
  paintHints(root, 'present');
  const tick = setInterval(() => { $('.clock', root).textContent = fmtClock(t0 ? (Date.now() - t0) / 1000 : 0); }, 500);

  // 진행 화면 탭을 닫으면 방송 화면의 소리·영상도 꺼지게 서버에 알린다(새로고침이면 서버가 기다렸다가 그대로 이어 간다)
  const onHide = (e) => { if (!e.persisted) link.beacon({ t: 'closing' }); };
  window.addEventListener('pagehide', onHide);

  renderLink();
  go(0, { first: true });
  return async () => {
    window.removeEventListener('pagehide', onHide);
    clearInterval(tick);
    unbind();
    await link.send({ t: 'state', idle: true });
    link.close();
    now.destroy(); nxt.destroy();
  };
}
