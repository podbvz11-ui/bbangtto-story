// 방송 소스: OBS·FreecShot의 브라우저 소스에 넣는 화면. 진행 화면이 시키는 대로 그림과 소리만 내보낸다.
// 진행 중이 아닐 때는 아무것도 그리지 않는다(투명).
import { db } from './db.js';
import { MediaStore } from './media.js';
import { createStage, effectiveBgm, setCustomThemes } from './stage.js';
import { connect } from './link.js';

// 전체 음량의 실제 소리 크기. 새 진행 화면은 mg(귀에 맞춘 값)를 보내고, 예전 진행 화면은 master만 보낸다(그대로 소리 크기).
const gainOf = (m) => Math.max(0, Math.min(1, +(m?.mg ?? m?.master ?? 0.8) || 0));

function makeAudio(getMedia) {
  let cur = null; // { id, el, vol }
  let master = 0.8, paused = false;
  const sfxs = new Set(); // 울리고 있는 효과음
  const fade = (el, to, ms, done) => {
    clearInterval(el._f);
    const from = el.volume, t0 = performance.now();
    el._f = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) { clearInterval(el._f); done?.(); }
    }, 40);
  };
  const start = (c) => c.el.play().then(() => { if (cur === c && !paused) fade(c.el, c.vol * master, 1400); });
  return {
    set(target, opt) {
      const mChanged = opt.master !== master, pChanged = opt.paused !== paused;
      master = opt.master; paused = opt.paused;
      const media = getMedia();
      if (target && !media?.get(target.id)) target = null;
      if (target && cur && cur.id === target.id) {
        cur.vol = target.volume;
        if (paused) { if (pChanged) { const c = cur; fade(c.el, 0, 500, () => c.el.pause()); } }
        else if (cur.el.paused) return start(cur);
        else if (mChanged) { clearInterval(cur.el._f); cur.el.volume = cur.vol * master; }
        else fade(cur.el, cur.vol * master, 600);
        return Promise.resolve();
      }
      if (cur) { const old = cur.el; fade(old, 0, 1400, () => old.pause()); cur = null; }
      if (!target) return Promise.resolve();
      const el = new Audio(media.url(target.id));
      el.loop = true; el.volume = 0;
      cur = { id: target.id, el, vol: target.volume };
      return paused ? Promise.resolve() : start(cur);
    },
    sfx(url) {
      const a = new Audio(url);
      a.volume = master;
      sfxs.add(a);
      a.onended = a.onerror = () => sfxs.delete(a);
      return a.play();
    },
    // 방송을 끄면 배경음뿐 아니라 아직 울리고 있는 효과음도 멈춘다
    stop() {
      if (cur) { const old = cur.el; fade(old, 0, 800, () => old.pause()); cur = null; }
      for (const a of sfxs) { const el = a; fade(el, 0, 300, () => el.pause()); }
      sfxs.clear();
    },
  };
}

// 연출용 소리(지지직, 쿵, TV 전원 등)를 파일 없이 즉석에서 만든다
function makeSynth() {
  let ctx;
  function noise(c, dur, vol, { type = 'highpass', freq = 800, at = 0, chop = false } = {}) {
    const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (chop && Math.floor(i / (c.sampleRate * 0.03)) % 2 ? 0.12 : 1);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
    src.buffer = buf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
  }
  function tone(c, type, f0, f1, dur, vol, at = 0) {
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  return (name, v) => {
    const c = (ctx ??= new AudioContext());
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (name === 'static') noise(c, 0.65, 0.3 * v);
    if (name === 'channel') { noise(c, 0.45, 0.3 * v); tone(c, 'square', 180, 60, 0.08, 0.18 * v); }
    if (name === 'glitch') { noise(c, 0.45, 0.28 * v, { chop: true, freq: 1500 }); tone(c, 'sawtooth', 1200, 90, 0.3, 0.1 * v); }
    if (name === 'thud') { tone(c, 'sine', 95, 28, 0.6, 0.9 * v); noise(c, 0.12, 0.3 * v, { type: 'lowpass', freq: 300 }); }
    if (name === 'tvoff') { tone(c, 'sine', 5000, 80, 0.38, 0.14 * v); noise(c, 0.06, 0.28 * v); tone(c, 'sine', 70, 30, 0.25, 0.5 * v, 0.02); }
    if (name === 'tvon') { tone(c, 'sine', 60, 40, 0.3, 0.55 * v); noise(c, 0.25, 0.18 * v, { at: 0.05 }); }
    if (name === 'buzz') for (const at of [0, 0.2, 0.42, 0.62, 0.9]) tone(c, 'sawtooth', 55, 50, 0.12, 0.28 * v, at);
    if (name === 'alarm') for (const at of [0, 0.5, 1]) tone(c, 'square', 440, 330, 0.35, 0.12 * v, at);
    if (name === 'burn') noise(c, 0.8, 0.28 * v, { type: 'bandpass', freq: 2500, chop: true });
    // --- 깜짝·긴장 연출용 ---
    if (name === 'bang') { noise(c, 0.5, 0.9 * v, { type: 'lowpass', freq: 3000 }); tone(c, 'sawtooth', 900, 60, 0.5, 0.5 * v); tone(c, 'sine', 120, 30, 0.7, 0.9 * v); tone(c, 'square', 1700, 700, 0.35, 0.22 * v); }
    if (name === 'slam') { tone(c, 'sine', 110, 30, 0.5, 1.0 * v); noise(c, 0.1, 0.7 * v, { type: 'lowpass', freq: 900 }); noise(c, 1.4, 0.12 * v, { type: 'bandpass', freq: 2600, at: 0.5 }); }
    if (name === 'crack') { noise(c, 0.08, 0.9 * v, { freq: 3000 }); for (const at of [0.09, 0.16, 0.2, 0.31, 0.45, 0.7]) noise(c, 0.04, 0.5 * v, { freq: 5000, at }); tone(c, 'sine', 90, 30, 0.3, 0.6 * v); }
    if (name === 'drone') { tone(c, 'sawtooth', 52, 49, 3.2, 0.22 * v); tone(c, 'sine', 55.5, 51, 3.2, 0.3 * v); tone(c, 'sine', 830, 790, 3, 0.03 * v); }
    if (name === 'whoosh') { noise(c, 0.7, 0.5 * v, { type: 'bandpass', freq: 600 }); tone(c, 'sine', 300, 70, 0.7, 0.25 * v); }
    if (name === 'thunder') { noise(c, 0.12, 0.8 * v, { freq: 2500 }); noise(c, 2.2, 0.5 * v, { type: 'lowpass', freq: 220, at: 0.1 }); tone(c, 'sine', 60, 28, 2, 0.6 * v, 0.1); }
    if (name === 'heart') for (const at of [0, 1, 2, 3]) { tone(c, 'sine', 70, 38, 0.22, 0.95 * v, at); tone(c, 'sine', 62, 34, 0.24, 0.7 * v, at + 0.3); }
    if (name === 'rise') { tone(c, 'sawtooth', 70, 290, 6, 0.1 * v); tone(c, 'sine', 140, 600, 6, 0.1 * v); tone(c, 'sine', 73, 310, 6, 0.1 * v); noise(c, 0.25, 0.5 * v, { type: 'lowpass', freq: 1500, at: 6 }); tone(c, 'sine', 100, 30, 0.5, 0.8 * v, 6); }
    if (name === 'knock') for (const at of [0, 0.38, 0.76]) { tone(c, 'sine', 190, 90, 0.09, 0.9 * v, at); noise(c, 0.04, 0.4 * v, { type: 'lowpass', freq: 1200, at }); }
    if (name === 'rumble') { noise(c, 2.6, 0.6 * v, { type: 'lowpass', freq: 110 }); tone(c, 'sine', 42, 30, 2.6, 0.6 * v); }
    if (name === 'drip') for (const at of [0.3, 1.5, 2.4, 3.6, 4.3]) tone(c, 'sine', 1300, 380, 0.09, 0.22 * v, at);
  };
}

export async function mountStageView(root) {
  document.title = '빵또스토리 방송 소스';
  document.documentElement.classList.add('is-stage');
  root.innerHTML = `<div class="stage-full" hidden></div><div class="unlock" hidden>소리를 켜려면 이 화면을 한 번 클릭해 주세요</div>`;
  const host = root.querySelector('.stage-full');
  const unlock = root.querySelector('.unlock');
  let media = null, stage = null, key = '', shown = null, last = null;
  let chain = Promise.resolve();
  const audio = makeAudio(() => media);
  const synth = makeSynth();
  let fxCfg = { on: true, master: 0.8 };
  const onSound = (name) => { if (fxCfg.on) synth(name, fxCfg.master); };

  // 일반 브라우저 탭에서는 클릭 전까지 소리가 막힐 수 있다(방송 프로그램의 브라우저 소스는 해당 없음)
  const blocked = (e) => {
    if (e?.name !== 'NotAllowedError') return;
    unlock.hidden = false;
    window.addEventListener('pointerdown', () => { unlock.hidden = true; if (last) audio.set(effectiveBgm(stage.story, last.index), { master: gainOf(last), paused: last.bgmPaused }).catch(() => {}); }, { once: true });
  };

  async function apply(m) {
    if (m.idle) {
      audio.stop();
      // 숨기기만 하면 영상(파일·유튜브)이 뒤에서 계속 재생되어 소리가 난다 → 무대를 통째로 치운다
      stage?.destroy();
      stage = null; media = null; key = '';
      host.hidden = true;
      unlock.hidden = true;
      last = null; shown = null;
      if (updateReady) location.reload(); // 방송 중에 미뤄 둔 새 버전 적용
      return;
    }
    const k = m.storyId + ':' + m.rev;
    if (k !== key) {
      const story = await db.getStory(m.storyId);
      if (!story) return;
      stage?.destroy();
      media = await new MediaStore(m.storyId).load();
      setCustomThemes(await db.listThemes());
      stage = createStage(host, { media, onSound });
      stage.setStory(story);
      stage.story = story;
      key = k;
      shown = null;
    }
    host.hidden = false;
    stage.fit(); // 숨겨진 동안에는 크기를 잴 수 없으므로, 보이게 한 직후 다시 맞춘다
    fxCfg = { on: m.fxSound !== false, master: gainOf(m) };
    stage.volume(fxCfg.master); // 영상 소리도 전체 음량을 따른다
    const first = shown === null;
    const moved = shown !== m.index;
    if (moved) {
      const sc = stage.story.scenes[m.index];
      stage.show(m.index, { revealed: m.revealed, instant: shown === null });
      if (shown !== null && sc?.sfx && media.get(sc.sfx)) audio.sfx(media.url(sc.sfx)).catch(blocked);
      shown = m.index;
    } else stage.reveal(m.revealed);
    stage.blackout(m.black);
    stage.power(!m.off, { instant: first });
    stage.hold(!!m.vpause);
    last = m;
    // TV가 꺼지면 배경음도 함께 잦아든다
    audio.set(effectiveBgm(stage.story, m.index), { master: gainOf(m), paused: !!m.bgmPaused || !!m.off }).catch(blocked);
  }

  const link = connect('stage', (m) => {
    if (m.t === 'state') chain = chain.then(() => apply(m)).catch(console.error);
    if (m.t === 'fx' && !host.hidden) stage?.fx(m.name);
    if (m.t === 'vseek' && !host.hidden) stage?.seek(m.how, m.sec);
    if (m.t === 'sfx' && media?.storyId === m.storyId && media.get(m.id)) audio.sfx(media.url(m.id)).catch(blocked);
  });

  // 방송 프로그램의 브라우저 소스는 한 번 열리면 계속 떠 있으므로, 사이트가 고쳐지면 스스로 다시 불러온다
  const FILES = ['index.html', 'css/stage.css', 'css/app.css', 'js/main.js', 'js/stage.js', 'js/stageview.js', 'js/link.js', 'js/db.js', 'js/media.js'];
  let stamp = null, updateReady = false;
  async function checkVersion() {
    try {
      const parts = await Promise.all(FILES.map((f) => fetch(f, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''))));
      let h = 0;
      for (const t of parts) { h = (h * 31 + t.length) | 0; for (let i = 0; i < t.length; i += 7) h = (h * 31 + t.charCodeAt(i)) | 0; }
      if (stamp === null) stamp = h;
      // 방송(이야기 진행) 중에는 절대 새로 고치지 않는다: 화면이 깜빡이고 배경음이 처음부터 다시 나온다.
      // 진행이 끝나 화면이 비어 있을 때만 새 버전으로 바꾼다.
      else if (stamp !== h) { updateReady = true; if (host.hidden) location.reload(); }
    } catch { /* 서버가 잠시 꺼져 있으면 다음에 다시 확인 */ }
  }
  // 공유 주소로 연 다른 스트리머의 소스는 확인하지 않는다(진행하는 쪽 인터넷을 아끼고, 프로그램이 바뀌면 어차피 주소도 새로 받는다)
  const remote = !['localhost', '127.0.0.1'].includes(location.hostname);
  if (!remote) checkVersion();
  const verT = remote ? 0 : setInterval(checkVersion, 15000);
  // 영상 장면이면 재생 위치를 진행 화면에 알려 준다
  const vT = setInterval(() => {
    const info = !host.hidden && last && stage?.mediaInfo();
    if (info) link.send({ t: 'vstat', index: last.index, ...info });
  }, 1000);

  return () => {
    clearInterval(verT); clearInterval(vT);
    document.documentElement.classList.remove('is-stage');
    link.close();
    audio.stop();
    stage?.destroy();
  };
}
