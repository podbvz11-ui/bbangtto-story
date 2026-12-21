// 무대(방송에 나가는 화면)를 그리는 공용 렌더러. 1920x1080 기준으로 그리고 창 크기에 맞춰 축소한다.
import { esc, uid } from './util.js';

export const THEMES = [
  ['projector', '심야 환등기'],
  ['book', '낡은 그림책'],
  ['press', '호외 신문'],
  ['crt', '낡은 브라운관 — 심야 방송·실화 괴담'],
  ['gwedam', '먹과 낙관 — 전통 괴담·귀신'],
  ['board', '수사 보드 — 미제 사건·범죄'],
  ['cosmic', '미확인 신호 — UFO·우주'],
  ['ancient', '황금 유적 — 고대 문명·유물'],
  ['deepsea', '심해 — 실종·바다·탐사'],
  ['urban', '심야 게시판 — 도시전설·인터넷 괴담'],
  ['casefile', '사건 파일 — 미제 사건·기밀 문서'],
  ['noir', '흑백 탐정 — 범죄·추리'],
  ['newsdesk', '심야 뉴스 속보 — 사건·사고'],
  ['redroom', '암실 — 스릴러·범죄 사진'],
  ['crimson', '핏빛 — 공포·잔혹 사건'],
  ['candle', '촛불 괴담회 — 귀신·괴담'],
  ['hanji', '옛날 옛적 — 전설·설화'],
  ['vhs', '홈비디오 테이프 — 실화 괴담·영상'],
  ['radio', '심야 라디오 — 사연·실화'],
  ['forest', '안개 숲 — 실종·산'],
  ['snow', '설원 — 조난·고립'],
  ['clear', '투명 (내 방송 화면 위에 얹기)'],
  ['chroma', '크로마키 (초록)'],
];
export const TRANSITIONS = [
  ['fade', '서서히'], ['slide', '밀어내기'], ['zoom', '다가오기'], ['dip', '암전 후 등장'], ['flash', '번쩍'], ['cut', '바로'],
  ['tv', '📺 TV 껐다 켜기'], ['channel', '📺 채널 돌리기'], ['static', '📺 지지직 노이즈'], ['glitch', '글리치'],
  ['blink', '눈 깜빡임'], ['burn', '필름 타들어감'], ['iris', '원형으로 열림'], ['shake', '쿵! 흔들림'],
  ['up', '아래에서 올라오기'], ['drop', '위에서 툭 떨어짐'], ['wipe', '옆으로 닦아내기'], ['doors', '문이 열리듯'], ['flip', '책장 넘기기'],
  ['blur', '흐렸다가 또렷하게'], ['through', '빨려 들어가기'], ['rewind', '📼 되감기'], ['invert', '반전 번쩍'], ['heartbeat', '심장 박동'],
  ['lightning', '번개'], ['fall', '화면이 쓰러짐'],
];
// 이야기 마무리 연출 [id, 이름, 길이(ms), 소리] — 끝나면 방송 소스가 투명해진다
export const ENDINGS = [
  ['tv', '📺 TV 꺼짐', 520, 'tvoff'], ['fade', '서서히 암전', 1500, null], ['iris', '원형으로 닫힘', 1150, null], ['curtain', '막이 내림', 1250, null],
  ['doors', '문이 닫힘', 1050, 'thud'], ['blink', '눈을 감음', 1100, null], ['burn', '필름이 타 버림', 1150, 'burn'], ['static', '신호 끊김', 1250, 'static'],
  ['shrink', '멀어지며 사라짐', 1250, null], ['blur', '꿈처럼 흐려짐', 1500, null], ['sink', '아래로 가라앉음', 1300, null],
];
const END_CLS = ENDINGS.map((e) => 'end-' + e[0]).concat('end-oning', 'tv-offing', 'tv-oning');
// 방송 중 버튼으로 바로 터뜨리는 즉석 연출 [id, 이름, 길이(ms), 소리]
export const EFFECTS = [
  ['static', '지지직', 700, 'static'], ['glitch', '글리치', 520, 'glitch'], ['shake', '쿵! 흔들림', 600, 'thud'],
  ['flash', '번쩍', 700, null], ['flicker', '정전 깜빡임', 1300, 'buzz'], ['red', '붉은 경고', 1500, 'alarm'],
  // 깜짝 놀래키기
  ['jump', '😱 깜짝!', 900, 'bang'], ['hand', '🖐 손자국 쾅', 2600, 'slam'], ['crack', '화면 깨짐', 2600, 'crack'], ['eyes', '어둠 속 눈', 3200, 'drone'],
  ['shadow', '그림자 스침', 900, 'whoosh'], ['dark', '불 꺼짐', 3000, 'thud'], ['lightning', '번개', 700, 'thunder'], ['invert', '심령 반전', 450, 'glitch'],
  // 긴장 올리기
  ['pulse', '💓 심장 박동', 4200, 'heart'], ['tunnel', '시야가 조여옴', 5000, 'drone'], ['creep', '서서히 다가감', 6500, 'rise'], ['knock', '똑똑똑', 1500, 'knock'],
  ['quake', '땅울림', 2600, 'rumble'], ['blood', '피가 흘러내림', 5200, 'drip'],
];
const FX_MS = { static: 700, glitch: 520, shake: 600, flash: 700, flicker: 1300, red: 1500, channel: 600, blink: 700, burn: 900, rewind: 800, invert: 450, heartbeat: 900, lightning: 700, fall: 900 };
const FX_SND = { static: 'static', glitch: 'glitch', shake: 'thud', flicker: 'buzz', red: 'alarm', channel: 'channel', burn: 'burn', rewind: 'static', heartbeat: 'thud', lightning: 'thud', fall: 'thud' };
// 화면 전체가 움직이는 전환: 연출 도중(swap ms)에 장면을 바꿔치기한다
for (const [k, , ms, snd] of EFFECTS) { FX_MS[k] ??= ms; if (snd) FX_SND[k] = snd; }
const SCREEN_TR = { tv: 470, channel: 250, static: 300, glitch: 220, blink: 300, burn: 380, shake: 0, rewind: 380, invert: 200, heartbeat: 430, lightning: 180, fall: 400 };
export const MOTIONS = [['none', '없음'], ['in', '천천히 확대'], ['out', '천천히 축소'], ['pan', '옆으로 흐르기']];
// ---- 내가 만든 테마 ----
export const FONTS = [
  ['Gowun Batang', '고운바탕 (명조)'], ['Nanum Myeongjo', '나눔명조'], ['Song Myung', '송명 (옛 활자)'], ['Noto Sans KR', '노토 산스 (고딕)'],
  ['Black Han Sans', '검은고딕 (굵은 제목)'], ['Do Hyeon', '도현 (간판체)'], ['Jua', '주아 (둥근체)'], ['Nanum Gothic Coding', '나눔고딕코딩 (고정폭)'],
  ['Nanum Pen Script', '나눔 손글씨 펜'], ['Gaegu', '개구 (손글씨)'], ['East Sea Dokdo', '동해독도 (붓글씨)'],
];
export const DEFAULT_CUSTOM = {
  name: '내 테마', bgType: 'radial', bg1: '#2a2340', bg2: '#0b0914', bgImage: '', dim: 0.2, vignette: true, texture: 'grain',
  accent: '#f2b84b', frameColor: '#ffffff', frameWidth: 4, frameRadius: 14, frameTilt: 0, glowColor: '#f2b84b', glowSize: 80,
  capFont: 'Gowun Batang', capSize: 46, capColor: '#ffffff', capStyle: 'plain', capBg: '#000000', capAlign: 'center',
  titleFont: 'Gowun Batang', titleSize: 128, titleColor: '#ffffff',
};
let customThemes = [];
export const setCustomThemes = (list) => { customThemes = Array.isArray(list) ? list : []; };
export const getCustomThemes = () => customThemes;
const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16) || 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const VARS = ['--bg', '--dim', '--acc', '--frame-bc', '--frame-bw', '--frame-r', '--frame-rot', '--glow', '--glow-size', '--cap-font', '--cap-size', '--cap-color', '--cap-bg', '--title-font', '--title-size', '--title-color'];
function customLook(def) {
  const d = { ...DEFAULT_CUSTOM, ...(def || {}) };
  const bg = d.bgType === 'image' && d.bgImage ? `url("${d.bgImage}") center / cover no-repeat, ${d.bg2}`
    : d.bgType === 'solid' ? d.bg1
    : d.bgType === 'linear' ? `linear-gradient(180deg, ${d.bg1}, ${d.bg2})`
    : `radial-gradient(ellipse 75% 70% at 50% 45%, ${d.bg1}, ${d.bg2})`;
  return {
    cls: `theme-custom tex-${d.texture} cap-${d.capStyle}${d.capAlign === 'left' ? ' cap-left' : ''}${d.vignette ? ' vig' : ''}`,
    vars: {
      '--bg': bg, '--dim': d.dim, '--acc': d.accent, '--frame-bc': d.frameColor, '--frame-bw': d.frameWidth + 'px', '--frame-r': d.frameRadius + 'px',
      '--frame-rot': d.frameTilt + 'deg', '--glow': rgba(d.glowColor, 0.5), '--glow-size': d.glowSize + 'px',
      '--cap-font': `'${d.capFont}'`, '--cap-size': d.capSize + 'px', '--cap-color': d.capColor, '--cap-bg': rgba(d.capBg, 0.82),
      '--title-font': `'${d.titleFont}'`, '--title-size': d.titleSize + 'px', '--title-color': d.titleColor,
    },
  };
}
export const themeName = (key) => (key?.startsWith('custom:') ? customThemes.find((t) => t.id === key.slice(7))?.name || '(지워진 테마)' : THEMES.find((t) => t[0] === key)?.[1] || key);

export const TYPES = [['image', '이미지'], ['split', '나란히'], ['video', '영상'], ['title', '제목'], ['text', '글']];

// 영상 링크 해석: 유튜브 · 비메오 · 영상 파일 주소 · 그 밖의 주소(그대로 끼워 넣기)
const secs = (t) => {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return +t;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
};
export function parseLink(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  const start = secs(u.searchParams.get('t') || u.searchParams.get('start') || '');
  const okId = (id) => (/^[\w-]{6,20}$/.test(id || '') ? id : null);
  let yt = null, tall = false;
  if (host === 'youtu.be') yt = okId(seg[0]);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (seg[0] === 'watch') yt = okId(u.searchParams.get('v'));
    else if (['shorts', 'live', 'embed', 'v'].includes(seg[0])) { yt = okId(seg[1]); tall = seg[0] === 'shorts'; }
  }
  if (yt) return { kind: 'youtube', id: yt, start, name: tall ? '유튜브 쇼츠' : '유튜브', w: tall ? 1080 : 1920, h: tall ? 1920 : 1080, thumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
  if (host === 'vimeo.com' && /^\d+$/.test(seg[0] || '')) return { kind: 'vimeo', id: seg[0], start, name: '비메오', w: 1920, h: 1080 };
  if (/\.(mp4|webm|m4v|mov|ogv)$/i.test(u.pathname)) return { kind: 'file', url: u.href, start, name: '영상 파일 주소', w: 1920, h: 1080 };
  return { kind: 'page', url: u.href, start: 0, name: host, w: 1920, h: 1080 };
}
// 장면이 영상 링크를 쓰는지 (링크가 있으면 올린 파일보다 링크가 먼저)
export const sceneLink = (scene) => (scene?.type === 'video' && scene.link ? parseLink(scene.link) : null);

export const newScene = (type = 'image', o = {}) => ({
  id: uid(), type, media: [], title: '', caption: '', notes: '',
  fit: 'contain', motion: 'none', transition: 'fade', veil: false, loop: false,
  bgm: { mode: 'keep', id: null, volume: BGM_POS }, sfx: null, ...o,
});
export const newStory = (title = '새 이야기') => ({
  id: uid(), title, theme: 'projector', showCounter: true, createdAt: Date.now(), updatedAt: Date.now(), volCurve: VOL_CURVE,
  scenes: [newScene('title', { title, caption: '' })],
});

// ---- 음량: 귀에 맞춘 슬라이더 ----
// 귀는 소리 크기를 '몇 배'로 느끼므로, 슬라이더 위치를 그대로 쓰면 위쪽 절반은 거의 안 바뀌고 0 근처에서만 확 줄어든다.
// 그래서 슬라이더 위치(0~1)를 제곱해서 실제 소리 크기로 쓴다: 가운데(0.5)가 대략 '절반 크기'로 들린다.
// 예전 방식(위치 = 소리 크기)으로 저장된 이야기는 volCurve 표시가 없고, 예전과 똑같은 크기로 낸다.
export const VOL_CURVE = 2;
const clamp01 = (x) => Math.max(0, Math.min(1, Number.isFinite(+x) ? +x : 0));
export const toGain = (pos) => clamp01(pos) ** 2; // 슬라이더 위치 → 소리 크기
export const toPos = (gain) => Math.round(Math.sqrt(clamp01(gain)) * 100) / 100; // 소리 크기 → 슬라이더 위치
export const BGM_POS = 0.78; // 새 배경음 기본 위치(예전 기본 0.6과 같은 크기)
// 장면 배경음 음량 값 → 실제 소리 크기
export const bgmGain = (story, v) => (story?.volCurve === VOL_CURVE ? toGain(v ?? BGM_POS) : clamp01(v ?? 0.6));
// 예전 방식 이야기를 새 방식으로 바꾼다(소리 크기는 그대로). 바꿨으면 true.
export function upgradeVolumes(story) {
  if (!story || story.volCurve === VOL_CURVE) return false;
  for (const s of story.scenes || []) if (s.bgm && s.bgm.volume != null) s.bgm.volume = toPos(s.bgm.volume);
  story.volCurve = VOL_CURVE;
  return true;
}
// 진행 화면의 '전체 음량' 위치. 예전 방식으로 저장된 값은 한 번만 같은 크기의 새 위치로 바꿔 둔다.
export function loadMasterPos() {
  let raw = null;
  try { raw = localStorage.getItem('bbangtto.master'); } catch {}
  try {
    if (localStorage.getItem('bbangtto.volCurve') !== String(VOL_CURVE)) {
      const pos = raw == null ? 0.9 : toPos(+raw);
      localStorage.setItem('bbangtto.master', pos);
      localStorage.setItem('bbangtto.volCurve', String(VOL_CURVE));
      return pos;
    }
  } catch {}
  return raw == null ? 0.9 : clamp01(raw);
}

// index 장면에서 흘러야 할 BGM (앞 장면의 지시를 이어받는다). volume은 실제 소리 크기.
export function effectiveBgm(story, index) {
  for (let i = Math.min(index, story.scenes.length - 1); i >= 0; i--) {
    const b = story.scenes[i].bgm;
    if (b?.mode === 'play' && b.id) return { id: b.id, volume: bgmGain(story, b.volume) };
    if (b?.mode === 'stop') return null;
  }
  return null;
}

const nl = (s) => esc(s).replace(/\n/g, '<br>');

const W = 1920, H = 1080;
export const DEFAULT_CAM = { on: true, avoid: true, x: 1400, y: 660, w: 480, h: 380 };
// 캠을 피해서 쓸 수 있는 가장 넓은 네모 (캠 왼쪽·오른쪽·위·아래 가운데 하나)
export function safeArea(story) {
  const c = story?.cam;
  if (!c?.on || c.avoid === false) return null;
  const x0 = Math.max(0, c.x), y0 = Math.max(0, c.y), x1 = Math.min(W, c.x + c.w), y1 = Math.min(H, c.y + c.h);
  if (x1 <= x0 || y1 <= y0) return null;
  const rs = [{ x: 0, y: 0, w: x0, h: H }, { x: x1, y: 0, w: W - x1, h: H }, { x: 0, y: 0, w: W, h: y0 }, { x: 0, y: y1, w: W, h: H - y1 }];
  const best = rs.sort((a, b) => b.w * b.h - a.w * a.h)[0];
  return best.w > 300 && best.h > 200 ? best : null;
}

export function createStage(host, { media, preview = false, onSound = () => {} } = {}) {
  host.classList.add('stage-host');
  host.innerHTML = `<div class="stage"><div class="screen"><div class="backdrop"></div><div class="layers"></div><div class="grain"></div><div class="counter"></div></div><div class="noise"></div><div class="lids"></div><div class="burn"></div><div class="red"></div><div class="flash"></div><div class="fxo"></div><div class="blackout"></div><div class="hint"></div></div>`;
  const stage = host.firstChild;
  const layers = stage.querySelector('.layers');
  const counter = stage.querySelector('.counter');
  const hint = stage.querySelector('.hint');
  const fit = () => {
    const s = Math.min(host.clientWidth / 1920, host.clientHeight / 1080) || 0.1;
    stage.style.transform = `translate(-50%,-50%) scale(${s})`;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(host);
  addEventListener('resize', fit);
  fit();

  let story = null, cur = null, black = false, off = false;
  let pending = null, tvT = null;
  let held = false; // 스트리머가 영상을 직접 멈춰 둔 상태
  let vol = 0.8; // 진행 화면의 '전체 음량'. 배경음뿐 아니라 영상 소리에도 똑같이 적용한다
  const vinfo = { t: 0, dur: 0, playing: false }; // 링크 영상(유튜브·비메오)이 알려 오는 재생 위치
  const fxT = {};

  // draft: 테마 만들기 창에서 저장 전 미리보기용 테마 정의
  function setStory(s, draft) {
    story = s;
    const key = s.theme || 'projector';
    const custom = draft || key.startsWith('custom:');
    const look = custom ? customLook(draft || customThemes.find((t) => t.id === key.slice(7))) : { cls: 'theme-' + key, vars: {} };
    VARS.forEach((v) => stage.style.removeProperty(v));
    Object.entries(look.vars).forEach(([k, v]) => stage.style.setProperty(k, String(v)));
    stage.className = `stage ${look.cls}${preview ? ' is-preview' : ''}${black ? ' is-black' : ''}${off ? ' is-off' : ''}`;
  }

  // 캠 자리 표시: 편집·진행 화면의 미리보기에만 그린다 (방송 소스에는 절대 나오지 않음)
  let camEl = null;
  function drawCam() {
    const c = preview && story?.cam?.on ? story.cam : null;
    if (!c) { camEl?.remove(); camEl = null; return; }
    if (!camEl) { camEl = document.createElement('div'); camEl.className = 'camzone'; stage.appendChild(camEl); }
    camEl.style.cssText = `left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;right:auto;bottom:auto`;
  }

  function linkTag(lk, scene) {
    const at = (scene.linkStart > 0 ? Math.floor(scene.linkStart) : 0) || lk.start || 0;
    if (lk.kind === 'file') return `<video src="${esc(lk.url)}${at ? '#t=' + at : ''}" playsinline preload="${preview ? 'metadata' : 'auto'}" ${scene.loop ? 'loop' : ''} ${preview ? 'muted' : ''}></video>`;
    // 미리보기에서는 영상을 틀지 않는다(편집·진행 화면에서 소리가 나거나 느려지지 않도록)
    if (preview) return `<div class="linkcard"${lk.thumb ? ` style="background-image:url(${lk.thumb})"` : ''}><b>▶</b><span>${esc(lk.name)} 영상 링크</span></div>`;
    const al = 'allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" tabindex="-1"';
    if (lk.kind === 'youtube') {
      // cc_load_policy=0: 유튜브가 자동으로 띄우는 자막(자동 생성 자막 포함)을 켜지 않는다
      const q = `autoplay=1&controls=0&rel=0&playsinline=1&iv_load_policy=3&disablekb=1&fs=0&enablejsapi=1&cc_load_policy=0${at ? '&start=' + at : ''}${scene.loop ? '&loop=1&playlist=' + lk.id : ''}`;
      // 위아래를 넉넉히 키워서 잘라 낸다: 유튜브가 띄우는 제목 줄과 로고가 화면 밖으로 밀려난다
      return `<div class="ytwrap"><iframe data-yt="1" src="https://www.youtube.com/embed/${lk.id}?${q}" ${al}></iframe></div>`;
    }
    if (lk.kind === 'vimeo') return `<iframe data-vm="1" src="https://player.vimeo.com/video/${lk.id}?autoplay=1&controls=0&title=0&byline=0&portrait=0${scene.loop ? '&loop=1' : ''}${at ? '#t=' + at + 's' : ''}" ${al}></iframe>`;
    return `<iframe src="${esc(lk.url)}" ${al}></iframe>`;
  }
  const ytCmd = (f, func, args = []) => { try { f.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch {} };
  const vmCmd = (f, method, value) => { try { f.contentWindow.postMessage(JSON.stringify(value === undefined ? { method } : { method, value }), '*'); } catch {} };
  // 지금 장면의 영상(파일·유튜브·비메오)에 전체 음량을 맞춘다
  function applyVolume(el = cur) {
    if (preview || !el) return;
    el.querySelectorAll('video').forEach((v) => { v.volume = vol; });
    el.querySelectorAll('iframe').forEach((f) => {
      if (f.dataset.yt) ytCmd(f, 'setVolume', [Math.round(vol * 100)]);
      else if (f.dataset.vm) vmCmd(f, 'setVolume', vol);
    });
  }
  // 유튜브·비메오 플레이어에게 재생 위치를 알려 달라고 한다
  function hookFrame(f) {
    f.addEventListener('load', () => {
      if (f.dataset.yt) try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'bbt', channel: 'widget' }), '*'); } catch {}
    });
  }
  function onFrameMsg(e) {
    const f = cur?.querySelector('iframe');
    if (!f || e.source !== f.contentWindow) return;
    let d = e.data;
    try { if (typeof d === 'string') d = JSON.parse(d); } catch { return; }
    if (!d || typeof d !== 'object') return;
    // 유튜브 자막 끄기: 시청자 설정(항상 자막 표시 등) 때문에 플레이어가 자막을 다시 켜는 일이 있어서,
    // 준비됐을 때와 재생이 시작될 때마다 자막 모듈을 내린다. 영상 화면 자체에 박힌 자막은 영향 없음.
    if (f.dataset.yt && (d.event === 'onReady' || (d.event === 'onStateChange' && d.info === 1) || d.info?.playerState === 1)) {
      const off = () => { ytCmd(f, 'unloadModule', ['captions']); ytCmd(f, 'unloadModule', ['cc']); ytCmd(f, 'setOption', ['captions', 'track', {}]); };
      off();
      setTimeout(off, 1500); // 재생 직후 자막을 늦게 띄우는 경우까지 한 번 더
    }
    // 유튜브 플레이어가 준비되면(또는 음량이 어긋나 있으면) 전체 음량으로 맞춘다
    if (f.dataset.yt && (d.event === 'onReady' || (typeof d.info?.volume === 'number' && Math.abs(d.info.volume - vol * 100) > 1))) ytCmd(f, 'setVolume', [Math.round(vol * 100)]);
    if (f.dataset.yt && d.info) {
      if (typeof d.info.currentTime === 'number') vinfo.t = d.info.currentTime;
      if (d.info.duration > 0) vinfo.dur = d.info.duration;
      if (typeof d.info.playerState === 'number') {
        vinfo.playing = d.info.playerState === 1 || d.info.playerState === 3;
        vinfo.ended = d.info.playerState === 0;
        if (held && vinfo.playing) ytCmd(f, 'pauseVideo'); // 멈춰 둔 채로 다시 열렸는데 자동 재생된 경우
      }
    }
    if (f.dataset.vm) {
      if (d.event === 'ready') {
        ['timeupdate', 'play', 'pause', 'ended'].forEach((ev) => vmCmd(f, 'addEventListener', ev));
        vmCmd(f, 'setVolume', vol);
        vmCmd(f, 'disableTextTrack'); // 비메오 자막도 끈다
        if (held) vmCmd(f, 'pause');
      }
      if (d.event === 'timeupdate' && d.data) { vinfo.t = d.data.seconds; vinfo.dur = d.data.duration; vinfo.playing = true; vinfo.ended = false; }
      if (d.event === 'play') { vinfo.playing = true; vinfo.ended = false; }
      if (d.event === 'pause') vinfo.playing = false;
      if (d.event === 'ended') { vinfo.playing = false; vinfo.ended = true; }
    }
  }
  if (!preview) addEventListener('message', onFrameMsg);
  // 장면을 떠나거나 화면을 끌 때 영상을 멈춘다 / 다시 켤 때 이어서 튼다
  function haltMedia(el) {
    el?.querySelectorAll('video').forEach((v) => v.pause());
    el?.querySelectorAll('iframe').forEach((f) => {
      if (f.dataset.yt) ytCmd(f, 'pauseVideo');
      else if (f.dataset.vm) vmCmd(f, 'pause');
      else if (!f.dataset.src) { f.dataset.src = f.src; f.src = 'about:blank'; }
    });
  }
  function resumeMedia(el) {
    if (held) return;
    el?.querySelectorAll('video').forEach((v) => v.play().catch(() => {}));
    el?.querySelectorAll('iframe').forEach((f) => {
      if (f.dataset.yt) ytCmd(f, 'playVideo');
      else if (f.dataset.vm) vmCmd(f, 'play');
      else if (f.dataset.src) { f.src = f.dataset.src; delete f.dataset.src; }
    });
  }

  // 일반 브라우저는 소리 나는 영상의 자동 재생을 막는다. 방송 화면을 한 번 누르면 재생된다(OBS에서는 필요 없음).
  if (!preview) window.addEventListener('pointerdown', () => { if (!off) resumeMedia(cur); });

  function mediaTag(m, scene) {
    if (m.kind === 'link') return linkTag(m.lk, scene);
    if (m.kind === 'video') {
      return `<video src="${media.url(m.id)}" playsinline preload="auto" ${scene.loop ? 'loop' : ''} ${preview ? 'muted' : ''}></video>`;
    }
    return `<img src="${media.url(m.id)}" alt="" draggable="false">`;
  }
  const empty = (txt) => `<div class="empty">${txt}</div>`;

  function build(scene) {
    const el = document.createElement('div');
    const cap = (scene.caption || '').trim();
    const visual = scene.type !== 'title' && scene.type !== 'text';
    const capPos = visual && scene.capPos ? scene.capPos : null; // 자막을 직접 놓은 자리(가운데 좌표)
    const capAuto = cap && !capPos;
    const A = safeArea(story);
    const kx = A ? A.w / W : 1, lostH = A ? H - A.h : 0;
    if (A) {
      el.style.setProperty('--sl', A.x + 'px'); el.style.setProperty('--st', A.y + 'px');
      el.style.setProperty('--sr', W - A.x - A.w + 'px'); el.style.setProperty('--sb', H - A.y - A.h + 'px');
      el.style.setProperty('--sk', kx.toFixed(3));
      el.style.setProperty('--sz', Math.max(0.6, Math.min(1, kx * 1.2, (A.h / H) * 1.2)).toFixed(3));
    }
    const box = scene.box && scene.box.w > 0 ? scene.box : null; // 이미지를 직접 놓은 자리
    const boxCss = box ? `left:${Math.round(box.x)}px;top:${Math.round(box.y)}px;width:${Math.round(box.w)}px;height:${Math.round(box.h)}px` : '';
    el.className = `layer type-${scene.type}${capAuto ? ' has-cap' : ''}${scene.veil ? ' veiled' : ''}`;
    const mo = `mo mo-${preview ? 'none' : scene.motion || 'none'}`;
    const label = scene.title?.trim() ? `<div class="label">${esc(scene.title)}</div>` : '';
    let html = '';
    if (scene.type === 'title') {
      html = `<div class="titlecard"><div class="orn"></div><h1>${nl(scene.title || '')}</h1>${cap ? `<p>${nl(cap)}</p>` : ''}</div>`;
    } else if (scene.type === 'text') {
      html = `<div class="textcard">${label}<p>${nl(cap || '')}</p></div>`;
    } else if (scene.type === 'split') {
      const ms = (scene.media || []).map((id) => media.get(id)).filter(Boolean);
      const panels = () => ms.map((m) => `<div class="panel"><div class="${mo}">${mediaTag(m, scene)}</div><div class="veilmark">?</div></div>`).join('');
      if (ms.length && box) html = `${label}<div class="split placed n${ms.length}" style="${boxCss}">${panels()}</div>`;
      else html = `<div class="body">${label}${ms.length
        ? `<div class="split n${ms.length}"${A ? ` style="width:${Math.round(1640 * kx)}px;height:${Math.max(240, (capAuto ? 800 : 880) - lostH)}px"` : ''}>${panels()}</div>`
        : empty('이미지를 2~3장 넣어 주세요')}</div>`;
    } else {
      const lk = sceneLink(scene);
      const m = lk ? { kind: 'link', lk, w: lk.w, h: lk.h } : media.get(scene.media?.[0]);
      if (!m) html = `<div class="body">${label}${empty(scene.type === 'video' ? '영상을 넣어 주세요' : '이미지를 넣어 주세요')}</div>`;
      else if (box) html = `${label}<figure class="frame placed" style="${boxCss}"><div class="${mo}">${mediaTag(m, scene)}</div><div class="veilmark">?</div></figure>`;
      else if (scene.fit === 'cover') html = `<div class="bleed"><div class="${mo}">${mediaTag(m, scene)}</div><div class="veilmark">?</div></div>${label}`;
      else {
        const s = Math.min((1600 * kx) / m.w, Math.max(200, (capAuto ? 790 : 900) - lostH) / m.h);
        html = `<div class="body">${label}<figure class="frame" style="width:${Math.round(m.w * s)}px;height:${Math.round(m.h * s)}px"><div class="${mo}">${mediaTag(m, scene)}</div><div class="veilmark">?</div></figure></div>`;
      }
    }
    if (cap && visual) html += capPos
      ? `<div class="caption placed" style="left:${Math.round(capPos.x)}px;top:${Math.round(capPos.y)}px;max-width:${Math.round(Math.max(300, Math.min(1500, 2 * Math.min(capPos.x, 1920 - capPos.x) - 40)))}px"><span>${nl(cap)}</span></div>`
      : `<div class="caption"><span>${nl(cap)}</span></div>`;
    el.innerHTML = html;
    return el;
  }

  // 다음에 나올 이미지를 미리 읽고 풀어 둔다. 전환이 시작되는 순간에 이미지를 푸느라 화면이 멈칫하지 않도록.
  const warmed = new Map();
  function warm(i) {
    for (const id of story?.scenes[i]?.media || []) {
      const m = media.get(id);
      if (!m || m.kind !== 'image' || warmed.has(id)) continue;
      const im = new Image();
      im.src = media.url(id);
      im.decode?.().catch(() => {});
      warmed.set(id, im);
    }
  }

  function playVideo(el) {
    const v = el.querySelector('video');
    if (!v) return;
    if (preview) { v.currentTime = 0.1; return; }
    if (held || off) return;
    v.play().catch(() => {
      v.muted = true;
      v.play().catch(() => {});
      hint.textContent = '영상 소리를 켜려면 무대 창을 한 번 클릭해 주세요';
      hint.classList.add('on');
      const on = () => { v.muted = false; hint.classList.remove('on'); window.removeEventListener('pointerdown', on); };
      window.addEventListener('pointerdown', on);
    });
  }

  // 즉석 연출 한 번 재생
  function fx(name, { sound = true } = {}) {
    const cls = 'fx-' + name;
    clearTimeout(fxT[name]);
    stage.classList.remove(cls);
    void stage.offsetWidth;
    stage.classList.add(cls);
    fxT[name] = setTimeout(() => stage.classList.remove(cls), FX_MS[name] || 800);
    if (sound && FX_SND[name]) onSound(FX_SND[name]);
  }

  // TV 전원: 화면이 가운데 선으로 접혔다가 사라진다 / 선에서 펼쳐진다
  function power(on, { instant = false } = {}) {
    if (on === !off) return;
    off = !on;
    clearTimeout(tvT);
    stage.classList.remove(...END_CLS);
    if (instant) { stage.classList.toggle('is-off', off); return; }
    const end = ENDINGS.find((e) => e[0] === story?.ending) || ENDINGS[0];
    const tv = end[0] === 'tv';
    if (off) {
      const cls = tv ? 'tv-offing' : 'end-' + end[0];
      stage.classList.add(cls);
      if (end[3]) onSound(end[3]);
      tvT = setTimeout(() => { stage.classList.add('is-off'); stage.classList.remove(cls); if (!preview) haltMedia(cur); }, end[2]);
    } else {
      stage.classList.remove('is-off');
      if (!preview) resumeMedia(cur);
      stage.classList.add(tv ? 'tv-oning' : 'end-oning');
      if (tv) onSound('tvon');
      tvT = setTimeout(() => stage.classList.remove('tv-oning', 'end-oning'), 720);
    }
  }

  let shownIndex = 0;
  function show(index, { revealed = false, instant = false, play = false } = {}) {
    if (!story) return;
    const scene = story.scenes[index];
    if (!scene) return;
    shownIndex = index;
    const el = build(scene);
    if (revealed) el.classList.remove('veiled');
    const tr = instant || (preview && !play) || off ? 'cut' : scene.transition || 'fade';
    clearTimeout(pending);
    if (cur) cur.style.visibility = '';
    [...layers.children].forEach((c) => { if (c !== cur) c.remove(); });
    const old = cur;
    cur = el;
    held = false;
    Object.assign(vinfo, { t: 0, dur: 0, playing: false, ended: false });
    if (!preview) el.querySelectorAll('iframe').forEach(hookFrame);
    applyVolume(el);
    haltMedia(old);
    layers.appendChild(el);
    if (tr in SCREEN_TR && old) {
      // 화면 전체 연출 뒤에서 장면을 바꿔치기
      el.style.visibility = 'hidden';
      if (tr === 'tv') {
        clearTimeout(tvT);
        stage.classList.remove('tv-oning');
        stage.classList.add('tv-offing');
        onSound('tvoff');
      } else fx(tr);
      pending = setTimeout(() => {
        old.remove();
        el.style.visibility = '';
        playVideo(el);
        if (tr === 'tv') {
          stage.classList.remove('tv-offing');
          stage.classList.add('tv-oning');
          onSound('tvon');
          tvT = setTimeout(() => stage.classList.remove('tv-oning'), 620);
        }
      }, SCREEN_TR[tr]);
    } else {
      if (tr === 'cut' || !old || tr in SCREEN_TR) {
        old?.remove();
        if (tr !== 'cut') el.classList.add('enter', 'tr-fade');
      } else {
        el.classList.add('enter', 'tr-' + tr);
        old.classList.add('leave', 'tr-' + tr);
        setTimeout(() => old.remove(), 1300);
        if (tr === 'flash') fx('flash');
      }
      setTimeout(() => el.classList.remove('enter'), 1400);
      playVideo(el);
    }
    drawCam();
    if (!preview) [index + 1, index + 2, index - 1].forEach(warm);
    const total = story.scenes.length;
    counter.innerHTML = `<b>${String(index + 1).padStart(2, '0')}</b><i>${String(total).padStart(2, '0')}</i>`;
    counter.style.display = story.showCounter === false || scene.type === 'title' ? 'none' : '';
  }

  return {
    el: stage,
    setStory,
    show,
    fx,
    power,
    reveal(on = true) { cur?.classList.toggle('veiled', !on); },
    blackout(on) { black = on; stage.classList.toggle('is-black', on); },
    fit,
    drawCam,
    // 영상 소리 크기(0~1). 진행 화면의 '전체 음량'
    volume(v) {
      v = Math.max(0, Math.min(1, +v));
      if (!Number.isFinite(v) || v === vol) return;
      vol = v;
      applyVolume();
    },
    // 영상까지 모두 멈추고 화면을 비운다. 그냥 숨기기만 하면 숨은 영상 소리가 계속 난다.
    destroy() {
      clearTimeout(pending); clearTimeout(tvT);
      haltMedia(cur);
      host.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
      ro.disconnect(); removeEventListener('resize', fit); removeEventListener('message', onFrameMsg); host.innerHTML = '';
      cur = null; // 화면을 클릭해도 지운 영상이 다시 틀어지지 않게
    },
    // 스트리머가 진행 화면에서 영상을 직접 멈추고 튼다
    hold(on) {
      if (held === !!on) return;
      held = !!on;
      if (off) return;
      if (held) haltMedia(cur);
      else {
        resumeMedia(cur);
        const v = cur?.querySelector('video');
        if (v?.ended) { v.currentTime = 0; v.play().catch(() => {}); }
      }
    },
    // 처음부터 / 몇 초 앞뒤로
    seek(how, sec = 0) {
      const scene = story?.scenes[shownIndex];
      const lk = scene && sceneLink(scene);
      const start = (scene?.linkStart > 0 ? Math.floor(scene.linkStart) : 0) || lk?.start || 0;
      const v = cur?.querySelector('video');
      if (v) {
        const to = how === 'start' ? (lk ? start : 0) : Math.max(0, Math.min((v.duration || 1e9) - 0.2, v.currentTime + sec));
        v.currentTime = to;
        if (!held && !off && v.paused) v.play().catch(() => {}); // 끝난 영상도 다시 튼다
        return;
      }
      const f = cur?.querySelector('iframe');
      if (!f) return;
      const to = how === 'start' ? start : Math.max(0, vinfo.t + sec);
      if (f.dataset.yt) { ytCmd(f, 'seekTo', [to, true]); if (!held) ytCmd(f, 'playVideo'); }
      else if (f.dataset.vm) { vmCmd(f, 'setCurrentTime', to); if (!held) vmCmd(f, 'play'); }
      else if (how === 'start') { const src = f.dataset.src || f.src; f.src = 'about:blank'; setTimeout(() => { if (held) f.dataset.src = src; else f.src = src; }, 50); }
      vinfo.t = to;
    },
    // 지금 장면 영상의 재생 위치(진행 화면에 보여 줄 것)
    mediaInfo() {
      const v = cur?.querySelector('video');
      if (v) return { kind: 'file', at: v.currentTime || 0, dur: isFinite(v.duration) ? v.duration : 0, playing: !v.paused && !v.ended, ended: v.ended, held };
      const f = cur?.querySelector('iframe');
      if (!f) return null;
      if (f.dataset.yt || f.dataset.vm) return { kind: f.dataset.yt ? 'youtube' : 'vimeo', at: vinfo.t, dur: vinfo.dur, playing: vinfo.playing && !held, ended: !!vinfo.ended, held };
      return { kind: 'page', held };
    },
  };
}
