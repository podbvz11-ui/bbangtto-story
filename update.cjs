// 빵또스토리 자동 업데이트
// 켤 때마다 깃허브에 올라온 최신 파일 목록(manifest.json)과 이 폴더를 비교해서, 달라진 파일만 받아 바꿉니다.
// - 이야기가 들어 있는 data 폴더와 node.exe는 절대 건드리지 않습니다.
// - 인터넷이 안 되거나 받다가 실패하면 아무것도 바꾸지 않고 지금 버전으로 그대로 켭니다.
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const TMP = path.join(ROOT, '.update');
const TIMEOUT = 8000;

// 업데이트로 바꿔도 되는 파일만 통과시킨다
const SAFE = /^(?:(?:css|js)\/[\w.-]+\.(?:css|js)|index\.html|server\.cjs|update\.cjs|update\.json|[^\/\\]+\.(?:pdf|txt))$/u;
const allowed = (p) => typeof p === 'string' && SAFE.test(p) && !p.includes('..');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const localSha = (p) => { try { return sha(fs.readFileSync(path.join(ROOT, p))); } catch { return null; } };

function get(url, redirects = 3) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'bbangtto-story-updater', 'Cache-Control': 'no-cache' }, timeout: TIMEOUT }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).href, redirects - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > 30e6) req.destroy(new Error('too large')); else chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function main() {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'update.json'), 'utf8')); } catch { return; }
  if (!cfg.repo || !/^[\w.-]+\/[\w.-]+$/.test(cfg.repo)) return;
  if (fs.existsSync(path.join(ROOT, '.git'))) return console.log('[업데이트] 원본(개발) 폴더라서 자동 업데이트를 건너뜁니다.');
  const base = `https://raw.githubusercontent.com/${cfg.repo}/${/^[\w.\/-]+$/.test(cfg.branch || '') ? cfg.branch : 'main'}/`;
  const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

  console.log('[업데이트] 새 버전이 있는지 확인하는 중...');
  let remote;
  try { remote = JSON.parse((await get(base + 'manifest.json?_=' + Date.now())).toString('utf8')); }
  catch (e) { return console.log('[업데이트] 확인하지 못했습니다(' + e.message + '). 지금 버전으로 켭니다.'); }
  if (!remote || typeof remote.files !== 'object') return console.log('[업데이트] 목록을 읽지 못했습니다. 지금 버전으로 켭니다.');

  let local = {};
  try { local = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')); } catch {}
  const want = Object.entries(remote.files).filter(([p, h]) => allowed(p) && /^[0-9a-f]{64}$/.test(h));
  const changed = want.filter(([p, h]) => localSha(p) !== h);
  const gone = Object.keys(local.files || {}).filter((p) => allowed(p) && !(p in remote.files) && fs.existsSync(path.join(ROOT, p)));
  if (!changed.length && !gone.length) {
    if (local.version !== remote.version) fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify(remote, null, 1));
    return console.log('[업데이트] 최신 버전입니다 (' + (remote.version || '?') + ').');
  }

  console.log(`[업데이트] 새 버전 ${remote.version || ''} 을(를) 받는 중... (파일 ${changed.length}개)`);
  fs.rmSync(TMP, { recursive: true, force: true });
  try {
    // 1) 전부 임시 폴더에 받아 검증한 다음에만 2) 제자리에 옮긴다. 하나라도 어긋나면 아무것도 바꾸지 않는다.
    for (const [p, h] of changed) {
      const buf = await get(base + enc(p) + '?_=' + Date.now());
      if (sha(buf) !== h) throw new Error('파일이 아직 다 올라오지 않았습니다: ' + p);
      const t = path.join(TMP, p);
      fs.mkdirSync(path.dirname(t), { recursive: true });
      fs.writeFileSync(t, buf);
    }
    for (const [p] of changed) {
      const dst = path.join(ROOT, p);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(TMP, p), dst);
    }
    for (const p of gone) fs.rmSync(path.join(ROOT, p), { force: true });
    fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify(remote, null, 1));
    console.log('[업데이트] 완료! 버전 ' + (remote.version || '') + (remote.notes ? '\n          바뀐 점: ' + remote.notes : ''));
  } catch (e) {
    console.log('[업데이트] 받지 못했습니다(' + e.message + '). 지금 버전으로 켭니다. 다음에 켤 때 다시 시도합니다.');
  } finally {
    fs.rmSync(TMP, { recursive: true, force: true });
  }
}

main().catch((e) => console.log('[업데이트] 건너뜀: ' + e.message)).finally(() => process.exit(0));
