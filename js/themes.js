// 내 테마 만들기: 배경·액자·자막·제목을 직접 골라 나만의 테마를 만들고 저장한다.
import { db } from './db.js';
import { esc, uid, toast, pickFiles } from './util.js';
import { createStage, DEFAULT_CUSTOM, FONTS, getCustomThemes, setCustomThemes } from './stage.js';

// 배경 이미지는 테마 안에 함께 저장되도록 1920px 이내 JPEG로 줄인다
async function toDataUrl(file) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const s = Math.min(1, 1920 / img.naturalWidth, 1080 / img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

// 결과: 적용할 테마 키('custom:<id>') | 지웠으면 'deleted:<id>' | 그냥 닫으면 null
export function openThemeEditor({ story, media, index = 0, editId = null }) {
  return new Promise((resolve) => {
    let themes = getCustomThemes().map((t) => ({ ...t }));
    let draft = themes.find((t) => t.id === editId) ? { ...DEFAULT_CUSTOM, ...themes.find((t) => t.id === editId) } : { ...DEFAULT_CUSTOM, id: uid(), name: `내 테마 ${themes.length + 1}` };
    let pvIndex = index;
    let deleted = null;

    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.tabIndex = -1;
    wrap.innerHTML = `<div class="sheet themesheet">
      <header><h2>내 테마 만들기</h2><select class="pickmine"></select><button class="btn sm" data-act="new">+ 새 테마</button><button class="btn sm" data-act="copy">복제</button>
        <span class="grow"></span><button class="btn ghost danger" data-act="del">삭제</button><button class="btn ghost" data-act="close">닫기</button><button class="btn primary" data-act="save">저장하고 적용</button></header>
      <div class="tbody">
        <div class="tpv"><div class="pv"></div>
          <div class="row tnav"><button class="btn sm" data-act="pprev">◀</button><span class="dim">미리보기 장면 <b class="pvno"></b></span><button class="btn sm" data-act="pnext">▶</button></div></div>
        <div class="tform"></div>
      </div></div>`;
    document.body.appendChild(wrap);
    const form = wrap.querySelector('.tform');
    const pick = wrap.querySelector('.pickmine');
    const stage = createStage(wrap.querySelector('.pv'), { media, preview: true });

    const color = (k, label) => `<label class="tf"><span>${label}</span><input type="color" data-k="${k}" value="${esc(draft[k])}"></label>`;
    const range = (k, label, min, max, step = 1) => `<label class="tf"><span>${label}</span><input type="range" data-k="${k}" data-num min="${min}" max="${max}" step="${step}" value="${draft[k]}"></label>`;
    const select = (k, label, opts) => `<label class="tf"><span>${label}</span><select data-k="${k}">${opts.map(([v, n]) => `<option value="${esc(v)}" ${v === draft[k] ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    const check = (k, label) => `<label class="tf chk"><input type="checkbox" data-k="${k}" ${draft[k] ? 'checked' : ''}> ${label}</label>`;

    function renderForm() {
      const exists = themes.some((t) => t.id === draft.id);
      pick.innerHTML = (exists ? '' : `<option value="${draft.id}" selected>(새 테마)</option>`) + themes.map((t) => `<option value="${t.id}" ${t.id === draft.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
      wrap.querySelector('[data-act=del]').hidden = !exists;
      form.innerHTML = `
        <section><h4>이름</h4><input type="text" data-k="name" value="${esc(draft.name)}" maxlength="30"></section>
        <section><h4>배경</h4>
          ${select('bgType', '종류', [['radial', '그라데이션 (가운데가 밝게)'], ['linear', '그라데이션 (위→아래)'], ['solid', '단색'], ['image', '이미지']])}
          ${draft.bgType === 'image'
            ? `<div class="tf"><span>이미지</span><button class="btn sm" data-act="bgimg">${draft.bgImage ? '바꾸기' : '이미지 고르기'}</button>${draft.bgImage ? '<button class="btn sm ghost" data-act="bgclear">지우기</button>' : ''}</div>`
            : color('bg1', draft.bgType === 'solid' ? '색' : draft.bgType === 'radial' ? '가운데 색' : '위쪽 색')}
          ${draft.bgType === 'radial' || draft.bgType === 'linear' ? color('bg2', draft.bgType === 'radial' ? '바깥 색' : '아래쪽 색') : ''}
          ${range('dim', '어둡게', 0, 0.9, 0.05)}
          ${check('vignette', '가장자리 어둡게')}
          ${select('texture', '질감', [['none', '없음'], ['grain', '필름 입자'], ['scan', 'TV 주사선'], ['paper', '종이결']])}
        </section>
        <section><h4>강조색 <span class="dim">소제목·장면 번호·장식</span></h4>${color('accent', '강조색')}</section>
        <section><h4>액자 <span class="dim">이미지 테두리</span></h4>
          ${color('frameColor', '테두리 색')}${range('frameWidth', '두께', 0, 30)}${range('frameRadius', '둥글기', 0, 60)}${range('frameTilt', '기울기', -4, 4, 0.5)}
          ${color('glowColor', '빛 번짐 색')}${range('glowSize', '빛 번짐 크기', 0, 220, 10)}
        </section>
        <section><h4>자막</h4>
          ${select('capFont', '글꼴', FONTS)}${range('capSize', '크기', 30, 72, 2)}${color('capColor', '글자 색')}
          ${select('capStyle', '모양', [['plain', '글자만'], ['box', '둥근 상자'], ['bar', '강조선 상자'], ['line', '윗줄']])}
          ${draft.capStyle === 'box' || draft.capStyle === 'bar' ? color('capBg', '상자 색') : ''}
          ${select('capAlign', '정렬', [['center', '가운데'], ['left', '왼쪽']])}
        </section>
        <section><h4>제목·글 장면</h4>${select('titleFont', '글꼴', FONTS)}${range('titleSize', '제목 크기', 80, 170, 2)}${color('titleColor', '글자 색')}</section>`;
    }
    function renderPreview() {
      stage.setStory(story, draft);
      stage.show(pvIndex, { instant: true, revealed: true });
      wrap.querySelector('.pvno').textContent = `${pvIndex + 1} / ${story.scenes.length}`;
    }
    function close(result) { stage.destroy(); wrap.remove(); resolve(result ?? (deleted ? 'deleted:' + deleted : null)); }

    form.addEventListener('input', (e) => {
      const t = e.target, k = t.dataset.k;
      if (!k) return;
      draft[k] = t.type === 'checkbox' ? t.checked : t.dataset.num !== undefined ? +t.value : t.value;
      if (k === 'bgType' || k === 'capStyle') renderForm();
      renderPreview();
    });
    pick.addEventListener('change', () => {
      const t = themes.find((x) => x.id === pick.value);
      if (t) { draft = { ...DEFAULT_CUSTOM, ...t }; renderForm(); renderPreview(); }
    });
    wrap.addEventListener('click', async (e) => {
      if (e.target === wrap) return;
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      try {
        if (act === 'close') return close();
        if (act === 'pprev' || act === 'pnext') { pvIndex = (pvIndex + (act === 'pnext' ? 1 : story.scenes.length - 1)) % story.scenes.length; return renderPreview(); }
        if (act === 'new') { draft = { ...DEFAULT_CUSTOM, id: uid(), name: `내 테마 ${themes.length + 1}` }; renderForm(); return renderPreview(); }
        if (act === 'copy') { draft = { ...draft, id: uid(), name: (draft.name + ' 복사본').slice(0, 30) }; renderForm(); return toast('복제했습니다. 고친 뒤 ‘저장하고 적용’을 눌러 주세요.'); }
        if (act === 'bgimg') {
          const [f] = await pickFiles('image/*', false);
          if (!f) return;
          draft.bgImage = await toDataUrl(f);
          renderForm(); return renderPreview();
        }
        if (act === 'bgclear') { draft.bgImage = ''; renderForm(); return renderPreview(); }
        if (act === 'del') {
          if (!confirm(`‘${draft.name}’ 테마를 지울까요?\n이 테마를 쓰던 이야기는 기본 모양으로 보입니다.`)) return;
          const next = themes.filter((t) => t.id !== draft.id);
          await db.saveThemes(next);
          themes = next; setCustomThemes(next);
          deleted = draft.id;
          return close();
        }
        if (act === 'save') {
          draft.name = (draft.name || '').trim() || '내 테마';
          const next = themes.some((t) => t.id === draft.id) ? themes.map((t) => (t.id === draft.id ? { ...draft } : t)) : [...themes, { ...draft }];
          await db.saveThemes(next);
          setCustomThemes(next);
          toast(`‘${draft.name}’ 테마를 저장했습니다`);
          return close('custom:' + draft.id);
        }
      } catch (err) { console.error(err); toast(err.message, 5000); }
    });
    wrap.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' && !/^(INPUT|SELECT)$/.test(e.target.tagName)) close(); });

    renderForm();
    renderPreview();
    wrap.focus();
  });
}
