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
    <section class="srcbar"><div><b>방송 소스 주소</b><span class="dim">OBS·FreecShot의 브라우저 소스에 넣는 주소 (1920×1080)</span></div><code>${STAGE_URL}</code><button class="btn primary" data-act="copyurl">주소 복사</button><button class="btn" data-act="srchelp">연결 방법</button></section>
    <main class="lib-grid"></main>
    <footer class="lib-foot">이야기와 자료는 이 PC의 빵또스토리 폴더(data)에 저장됩니다. <b>내보내기</b>로 파일 하나로 백업하거나 다른 PC로 옮길 수 있습니다. <span class="ver"></span></footer>`;
  fetch('/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((m) => { const v = root.querySelector('.ver'); if (m?.version && v) v.textContent = '· 버전 ' + m.version; }).catch(() => {});
  const grid = root.querySelector('.lib-grid');

  async function render() {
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
          <a class="btn" href="#/edit/${s.id}">편집</a>
          <span class="grow"></span>
          <button class="btn ghost" data-act="dup" title="복제">복제</button>
          <button class="btn ghost" data-act="export" title="파일로 내보내기">내보내기</button>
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
