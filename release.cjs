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
const d = new Date(), z = (n) => String(n).padStart(2, '0');
const version = `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
const files = Object.fromEntries(list.map((p) => [p, sha(p)]));
fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify({ version, notes: process.argv[2] || '', files }, null, 1));
console.log('버전 ' + version + ' · 파일 ' + list.length + '개');
