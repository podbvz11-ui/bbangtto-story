// 배포 준비: 업데이트로 내보낼 파일들의 목록(manifest.json)을 새로 만든다.
//   node release.cjs "바뀐 점 한 줄"
// 이 파일을 실행한 뒤 깃허브에 올리면(git push) 다른 사람들의 빵또스토리가 다음에 켤 때 자동으로 바뀐다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = __dirname;
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex');
const list = ['index.html', 'server.cjs', 'update.cjs', 'update.json'];
for (const d of ['css', 'js']) for (const f of fs.readdirSync(path.join(ROOT, d)).sort()) if (/^[\w.-]+\.(css|js)$/.test(f)) list.push(d + '/' + f);
for (const f of fs.readdirSync(ROOT).sort()) if (/\.(pdf|txt)$/.test(f)) list.push(f);
// 공유하기로 한 이야기(shared.json)를 stories/<id>/ 로 복사한다. 여기 들어간 것만 깃허브에 올라간다.
const ID = /^[a-z0-9]{6,40}$/i;
const OUT = path.join(ROOT, 'stories');
let raw = [];
try { raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared.json'), 'utf8')); } catch {}
const ids = Array.isArray(raw) ? raw : raw.ids || [];
const editable = new Set(Array.isArray(raw) ? [] : raw.edit || []); // 편집을 허락한 이야기(나머지는 받는 쪽에서 잠김)
fs.rmSync(OUT, { recursive: true, force: true });
const stories = {};
for (const id of ids) {
  const src = path.join(ROOT, 'data', id);
  if (!ID.test(id) || !fs.existsSync(path.join(src, 'story.json'))) { console.log('건너뜀(이야기 없음): ' + id); continue; }
  const rel = ['story.json'];
  const mdir = path.join(src, 'media');
  if (fs.existsSync(mdir)) for (const f of fs.readdirSync(mdir).sort()) if (/^[a-z0-9]{6,40}\.(bin|json|thumb)$/i.test(f)) rel.push('media/' + f);
  const big = rel.find((r) => fs.statSync(path.join(src, r)).size > 95e6);
  const story = JSON.parse(fs.readFileSync(path.join(src, 'story.json'), 'utf8'));
  if (big) { console.log(`건너뜀: "${story.title}" — 95MB가 넘는 파일이 있어 깃허브에 올릴 수 없습니다.`); continue; }
  const files = {};
  let size = 0;
  for (const r of rel) {
    const buf = fs.readFileSync(path.join(src, r));
    fs.mkdirSync(path.dirname(path.join(OUT, id, r)), { recursive: true });
    fs.writeFileSync(path.join(OUT, id, r), buf);
    files[r] = crypto.createHash('sha256').update(buf).digest('hex');
    size += buf.length;
  }
  const ver = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16);
  stories[id] = { title: story.title, ver, size, files, edit: editable.has(id) };
  console.log(`공유 이야기: "${story.title}" (${(size / 1e6).toFixed(1)}MB, 파일 ${rel.length}개, ${editable.has(id) ? '편집 허용' : '편집 잠금'})`);
}
const d = new Date(), z = (n) => String(n).padStart(2, '0');
const version = `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
const files = Object.fromEntries(list.map((p) => [p, sha(p)]));
fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify({ version, notes: process.argv[2] || '', files, stories }, null, 1));
console.log('버전 ' + version + ' · 파일 ' + list.length + '개');
