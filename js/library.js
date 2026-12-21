import { db, mediaUrl, thumbUrl } from './db.js';
import { esc, fmtDate, toast, download, pickFiles } from './util.js';
import { newStory } from './stage.js';
import { exportStory, importStory } from './media.js';
import { STAGE_URL, sourceHelp, copyStageUrl } from './source.js';
import { bindKeys, paintHints, openKeySettings } from './keys.js';

export async function mountLibrary(root) {
  document.title = '빵또스토리';
  const urls = [];
  root.innerHTML = `
    <header class="lib-head">
      <div class="brand"><span class="lamp"></span><div><h1>빵또스토리</h1><p>이야기를 미리 엮어 두고, 방송에서는 넘기기만 하세요.</p></div></div>
      <div class="row"><button class="btn ghost" data-act="keys">단축키</button><button class="btn" data-act="import">가져오기 <span data-key="import"></span></button><button class="btn primary" data-act="new">+ 새 이야기 <span data-key="new"></span></button></div>
    </header>
    <section class="srcbar"><div><b>방송 소스 주소</b><span class="dim">OBS·FreecShot의 브라우저 소스에 넣는 주소 (1920×1080) · 이 PC 전용</span></div><code>${STAGE_URL}</code><button class="btn primary" data-act="copyurl">주소 복사</button><button class="btn" data-act="srchelp">연결 방법 · 다른 스트리머와 공유</button></section>
    <main class="lib-grid"></main>
    <footer class="lib-foot">이야기와 자료는 이 PC의 빵또스토리 폴더(data)에 저장됩니다. <b>내보내기</b>로 파일 하나로 백업하거나 다른 PC로 옮길 수 있습니다. <span class="ver"></span></footer>`;
  fetch('/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((m) => { const v = root.querySelector('.ver'); if (m?.version && v) v.textContent = '· 버전 ' + m.version; }).catch(() => {});
  const grid = root.querySelector('.lib-grid');

  // 공유 목록: 깃허브에 올리는 원본 폴더에서만 버튼이 보인다
  let share = { dev: false, ids: [], edit: [] };
  const loadShare = async () => { try { const r = await fetch('/api/share', { cache: 'no-store' }); if (r.ok) share = await r.json(); } catch {} };

  async function render() {
    await loadShare();
    const stories = await db.listStories();
    if (!stories.length) {
      grid.innerHTML = `<div class="lib-empty"><h2>아직 이야기가 없어요</h2><p>‘새 이야기’를 눌러 첫 번째 미스테리를 엮어 보세요.<br>이미지 여러 장을 한꺼번에 끌어다 놓으면 장면이 자동으로 만들어집니다.</p></div>`;
      return;
    }
    const cards = await Promise.all(stories.map(async (s) => {
      const mid = s.scenes.flatMap((sc) => sc.media || []).find(Boolean);
      const cover = mid ? thumbUrl(s.id, mid) : '';
      return `<article class="card" data-id="${s.id}">
        <a class="cover theme-${esc(s.theme)}" href="#/edit/${s.id}" ${cover ? `style="background-image:url(${cover})"` : ''}>${cover ? '' : '<span>표지 없음</span>'}</a>
        <div class="meta"><h3>${esc(s.title)}</h3><p>장면 ${s.scenes.length}개 · ${fmtDate(s.updatedAt)}</p></div>
        <div class="row">
          <a class="btn primary" href="#/present/${s.id}">▶ 방송</a>
          ${s.locked
            ? `<a class="btn" href="#/edit/${s.id}" title="공유받은 이야기라 내용은 고칠 수 없습니다. 장면을 둘러보고 캠 위치만 바꿀 수 있습니다.">보기 · 캠 위치</a>`
            : `<a class="btn" href="#/edit/${s.id}">편집</a>`}
          <span class="grow"></span>
          ${share.dev ? `<button class="btn ghost sharebtn${share.ids.includes(s.id) ? ' on' : ''}" data-act="share" title="켜 두면 '업데이트 올리기'를 할 때 이 이야기가 깃허브에 올라가서, 다른 스트리머의 빵또스토리에 자동으로 추가됩니다.">${share.ids.includes(s.id) ? '공유 중' : '공유'}</button>` : ''}
          ${share.dev && share.ids.includes(s.id) ? `<button class="btn ghost editbtn${share.edit.includes(s.id) ? ' on' : ''}" data-act="allowedit" title="받는 사람이 이 이야기를 고칠 수 있게 할지 정합니다. 기본은 잠금입니다.">${share.edit.includes(s.id) ? '편집 허용' : '편집 잠금'}</button>` : ''}
          ${s.locked ? '<span class="lockmark" title="공유받은 이야기입니다. 만든 사람이 허락하지 않아 내용을 고치거나 복제·내보내기를 할 수 없습니다.">🔒 공유받은 이야기</span>' : `<button class="btn ghost" data-act="dup" title="복제">복제</button>
          <button class="btn ghost" data-act="export" title="파일로 내보내기">내보내기</button>`}
          <button class="btn ghost danger" data-act="del" title="삭제">삭제</button>
        </div>
      </article>`;
    }));
    grid.innerHTML = cards.join('');
  }

  const editKeys = () => openKeySettings('library').then(() => paintHints(root, 'library'));
  const press = (act) => root.querySelector(`[data-act="${act}"]`)?.click();
  const unbind = bindKeys('library', { new: () => press('new'), import: () => press('import'), copyurl: copyStageUrl, srchelp: sourceHelp, keys: editKeys });
  paintHints(root, 'library');

  root.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'keys') return editKeys();
    if (act === 'copyurl') return copyStageUrl();
    if (act === 'srchelp') return sourceHelp();
    const id = e.target.closest('.card')?.dataset.id;
    try {
      if (act === 'new') {
        const s = await db.putStory(newStory());
        location.hash = '#/edit/' + s.id;
      } else if (act === 'share') {
        const on = !share.ids.includes(id);
        if (on && !confirm('이 이야기를 공유 목록에 넣을까요?\n\n"업데이트 올리기"를 하면 이야기의 사진·영상·소리·진행 메모가 깃허브에 올라가 누구나 받을 수 있게 됩니다.\n남의 사진이나 음악이 들어 있다면 공개해도 되는 자료인지 먼저 확인해 주세요.')) return;
        const ids = on ? [...share.ids, id] : share.ids.filter((x) => x !== id);
        const r = await fetch('/api/share', { method: 'PUT', body: JSON.stringify({ ids, edit: share.edit.filter((x) => ids.includes(x)) }) });
        if (!r.ok) throw new Error('공유 목록을 저장하지 못했습니다. 실행 창을 닫았다가 다시 켜 주세요.');
        toast(on ? '공유 목록에 넣었습니다. "업데이트 올리기"를 하면 다른 스트리머에게 전달됩니다.' : '공유 목록에서 뺐습니다. 이미 받은 사람의 이야기는 지워지지 않습니다.', 4500);
        render();
      } else if (act === 'allowedit') {
        const on = !share.edit.includes(id);
        const edit = on ? [...share.edit, id] : share.edit.filter((x) => x !== id);
        const r = await fetch('/api/share', { method: 'PUT', body: JSON.stringify({ ids: share.ids, edit }) });
        if (!r.ok) throw new Error('공유 설정을 저장하지 못했습니다. 실행 창을 닫았다가 다시 켜 주세요.');
        toast(on ? '받는 사람이 이 이야기를 고칠 수 있게 했습니다. "업데이트 올리기" 뒤에 반영됩니다.' : '받는 사람은 이 이야기를 고칠 수 없습니다(캠 위치만 가능). "업데이트 올리기" 뒤에 반영됩니다.', 4500);
        render();
      } else if (act === 'import') {
        const [f] = await pickFiles('.zip', false);
        if (!f) return;
        await importStory(f);
        toast('이야기를 가져왔습니다');
        render();
      } else if (act === 'export' || act === 'dup') {
        const s = await db.getStory(id);
        toast(act === 'dup' ? '복제하는 중…' : '내보낼 파일을 만드는 중…');
        const zip = await exportStory(s);
        if (act === 'export') download(zip, `${s.title.replace(/[\\/:*?"<>|]/g, '_')}.빵또스토리.zip`);
        else {
          const copy = await importStory(zip);
          copy.title = s.title + ' (복사본)';
          await db.putStory(copy);
          render();
        }
      } else if (act === 'del') {
        const s = await db.getStory(id);
        if (!confirm(`‘${s.title}’ 이야기와 그 안의 자료를 모두 지울까요?\n되돌릴 수 없습니다.`)) return;
        await db.deleteStory(id);
        render();
      }
    } catch (err) { console.error(err); toast('실패: ' + err.message, 4000); }
  });

  await render();
  return unbind;
}
