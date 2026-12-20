// 자료함: 이미지·소리·영상을 올리고, 고르고, 지우는 창
import { esc, fmtSize, fmtClock, pickFiles, toast } from './util.js';
import { ACCEPT } from './media.js';

const KINDS = [['image', '이미지'], ['audio', '소리'], ['video', '영상']];

// kind: 'image' | 'audio' | 'video' | null(전체 관리). 고른 자료의 id를 돌려준다(닫으면 null).
export function openPicker(media, kind, { isUsed = () => false, onDelete = () => {} } = {}) {
  return new Promise((resolve) => {
    let tab = kind || 'image';
    const audio = new Audio();
    let playing = null;
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `<div class="sheet">
      <header><h2>${kind ? KINDS.find((k) => k[0] === kind)[1] + ' 고르기' : '자료함'}</h2>
        <div class="tabs"></div><span class="grow"></span>
        <button class="btn primary" data-act="upload">+ 파일 올리기</button><button class="btn ghost" data-act="close">닫기</button></header>
      <div class="pick-body"></div>
      <footer>파일을 이 창에 끌어다 놓아도 올라갑니다. ${kind ? '항목을 누르면 선택됩니다.' : ''}</footer></div>`;
    document.body.appendChild(wrap);
    const body = wrap.querySelector('.pick-body');
    const tabs = wrap.querySelector('.tabs');

    function render() {
      tabs.innerHTML = kind ? '' : KINDS.map(([k, n]) => `<button class="${k === tab ? 'on' : ''}" data-tab="${k}">${n} ${media.list(k).length}</button>`).join('');
      const list = media.list(tab);
      if (!list.length) { body.innerHTML = `<div class="pick-empty">아직 올린 ${KINDS.find((k) => k[0] === tab)[1]} 자료가 없습니다.</div>`; return; }
      if (tab === 'audio') {
        body.innerHTML = `<ul class="alist">${list.map((m) => `<li data-id="${m.id}">
          <button class="btn ghost play" data-play="${m.id}">${playing === m.id ? '■' : '▶'}</button>
          <span class="nm">${esc(m.name)}</span><span class="dim">${fmtClock(m.duration || 0)} · ${fmtSize(m.size)}</span>
          <button class="btn ghost danger" data-del="${m.id}">삭제</button></li>`).join('')}</ul>`;
      } else {
        body.innerHTML = `<div class="mgrid">${list.map((m) => `<figure data-id="${m.id}">
          <div class="th" style="background-image:url(${media.thumb(m.id)})">${m.kind === 'video' ? '<i>▶</i>' : ''}</div>
          <figcaption>${esc(m.name)}</figcaption><button class="x" data-del="${m.id}" title="삭제">×</button></figure>`).join('')}</div>`;
      }
    }

    async function upload(files) {
      let n = 0;
      for (const f of files) {
        try { const r = await media.add(f); tab = kind || r.kind; n++; }
        catch (e) { toast(e.message, 3500); }
      }
      if (n) render();
    }
    function close(v) { audio.pause(); wrap.remove(); resolve(v); }

    wrap.addEventListener('click', async (e) => {
      const t = e.target;
      if (t === wrap || t.dataset.act === 'close') return close(null);
      if (t.dataset.act === 'upload') return upload(await pickFiles(kind ? ACCEPT[kind] : ACCEPT.any));
      if (t.dataset.tab) { tab = t.dataset.tab; return render(); }
      if (t.dataset.play) {
        const id = t.dataset.play;
        if (playing === id) { audio.pause(); playing = null; }
        else { audio.src = media.url(id); audio.play(); playing = id; audio.onended = () => { playing = null; render(); }; }
        return render();
      }
      if (t.dataset.del) {
        const id = t.dataset.del;
        if (isUsed(id) && !confirm('장면에서 사용 중인 자료입니다. 지우면 해당 장면에서도 빠집니다. 지울까요?')) return;
        if (playing === id) { audio.pause(); playing = null; }
        await media.remove(id);
        onDelete(id);
        return render();
      }
      const item = t.closest('[data-id]');
      if (item && kind) close(item.dataset.id);
    });
    wrap.addEventListener('dragover', (e) => e.preventDefault());
    wrap.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); upload([...e.dataTransfer.files]); });
    wrap.tabIndex = -1;
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); e.stopPropagation(); });
    render();
    wrap.focus();
  });
}
