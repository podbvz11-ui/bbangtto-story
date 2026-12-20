// 빵또스토리 로컬 서버 (이 PC에서만 접속 가능)
// - 사이트 파일 제공
// - 이야기·자료를 data 폴더에 저장
// - 진행 화면(스트리머)의 조작을 방송 소스(OBS/FreecShot 브라우저 소스)로 중계
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { exec } = require('child_process');

const PORT = +process.env.PORT || 7890;
const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const URL_HOME = `http://localhost:${PORT}`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
const ID = /^[a-z0-9]{6,40}$/i;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);

const clients = new Set(); // { res, role, cid }
let lastState = null;

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const fail = (res, code, msg) => json(res, code, { error: msg });
const readBody = (req, limit = 20e6) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});
const readJson = async (file) => JSON.parse(await fsp.readFile(file, 'utf8'));
const storyDir = (id) => path.join(DATA, id);
const mediaDir = (id) => path.join(DATA, id, 'media');

// 공유 목록 형식 맞추기: 예전 형식(배열) → { ids, edit }
const normShare = (raw) => {
  const ids = Array.isArray(raw) ? raw : Array.isArray(raw?.ids) ? raw.ids : [];
  const edit = Array.isArray(raw?.edit) ? raw.edit.filter((x) => ids.includes(x)) : [];
  return { ids: ids.filter((x) => typeof x === 'string'), edit };
};
// 공유받은 이야기 잠금: 자동 업데이트가 data/_shared.json 에 적어 둔 locked 표시를 따른다.
// 잠긴 이야기는 내용을 고칠 수 없고, 캠 위치만 data/_cam.json 에 따로 저장된다(새 판이 와도 유지).
async function lockedIds() {
  try { const r = await readJson(path.join(DATA, '_shared.json')); return new Set(Object.keys(r).filter((k) => r[k]?.locked)); } catch { return new Set(); }
}
const camFile = () => path.join(DATA, '_cam.json');
async function camMap() { try { return await readJson(camFile()); } catch { return {}; } }
const dress = (s, locked, cams) => (locked.has(s.id) ? { ...s, cam: cams[s.id] || s.cam, locked: true } : s);
const LOCK_MSG = '공유받은 이야기는 고칠 수 없습니다.';

function push(msg, exceptCid) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const c of clients) if (c.cid !== exceptCid) c.res.write(line);
}
const presence = () => push({ t: 'presence', stages: [...clients].filter((c) => c.role === 'stage').length });

function sendFile(req, res, file, type, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    const head = { 'Content-Type': type, 'Cache-Control': cache, 'Accept-Ranges': 'bytes' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let start = m[1] ? +m[1] : Math.max(0, st.size - +m[2]);
      let end = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

async function api(req, res, parts, url) {
  const m = req.method;
  // 실시간 연결
  if (parts[1] === 'events' && m === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 1000\n\n');
    const c = { res, role: url.searchParams.get('role') || '', cid: url.searchParams.get('cid') || '' };
    clients.add(c);
    if (lastState) res.write(`data: ${JSON.stringify(lastState)}\n\n`);
    presence();
    req.on('close', () => { clients.delete(c); presence(); });
    return;
  }
  if (parts[1] === 'msg' && m === 'POST') {
    const { from, msg } = JSON.parse(await readBody(req, 1e6));
    if (msg?.t === 'state') lastState = msg;
    push(msg, from);
    return json(res, 200, { ok: true });
  }
  // 다른 스트리머에게 자동으로 나눠 줄 이야기 목록. 깃허브에 올리는 원본 폴더(.git 있음)에서만 켜진다.
  if (parts[1] === 'share') {
    const dev = fs.existsSync(path.join(ROOT, '.git'));
    const file = path.join(ROOT, 'shared.json');
    if (m === 'GET') { let raw = []; try { raw = await readJson(file); } catch {} return json(res, 200, { dev, ...normShare(raw) }); }
    if (m === 'PUT' && dev) {
      const v = normShare(JSON.parse(await readBody(req, 1e5)));
      if (![...v.ids, ...v.edit].every((x) => ID.test(x))) return fail(res, 400, 'bad ids');
      await fsp.writeFile(file, JSON.stringify(v, null, 1));
      return json(res, 200, { ok: true });
    }
  }
  // 내가 만든 테마 (전체 목록을 한 파일로)
  if (parts[1] === 'themes') {
    const file = path.join(DATA, '_themes.json');
    if (m === 'GET') { try { return json(res, 200, await readJson(file)); } catch { return json(res, 200, []); } }
    if (m === 'PUT') {
      const body = await readBody(req, 60e6);
      if (!Array.isArray(JSON.parse(body))) return fail(res, 400, 'bad themes');
      await fsp.mkdir(DATA, { recursive: true });
      await fsp.writeFile(file + '.tmp', body);
      await fsp.rename(file + '.tmp', file);
      return json(res, 200, { ok: true });
    }
  }
  // 이야기
  if (parts[1] === 'stories') {
    const id = parts[2];
    if (!id && m === 'GET') {
      await fsp.mkdir(DATA, { recursive: true });
      const out = [];
      const locked = await lockedIds(), cams = await camMap();
      for (const d of await fsp.readdir(DATA)) {
        try { out.push(dress(await readJson(path.join(DATA, d, 'story.json')), locked, cams)); } catch {}
      }
      return json(res, 200, out);
    }
    if (!ID.test(id || '')) return fail(res, 400, 'bad id');
    if (parts[3] === 'media' && m === 'GET') {
      const out = [];
      let files = [];
      try { files = await fsp.readdir(mediaDir(id)); } catch {}
      for (const f of files) if (f.endsWith('.json')) { try { out.push(await readJson(path.join(mediaDir(id), f))); } catch {} }
      return json(res, 200, out);
    }
    if (m === 'GET') {
      let s;
      try { s = await readJson(path.join(storyDir(id), 'story.json')); } catch { return fail(res, 404, 'not found'); }
      return json(res, 200, dress(s, await lockedIds(), await camMap()));
    }
    if (m === 'PUT') {
      const obj = JSON.parse(await readBody(req));
      if ((await lockedIds()).has(id)) { // 잠긴 이야기: 캠 위치만 따로 저장하고 내용은 그대로 둔다
        const cams = await camMap();
        if (obj.cam && typeof obj.cam === 'object') cams[id] = obj.cam;
        await fsp.writeFile(camFile(), JSON.stringify(cams, null, 1));
        return json(res, 200, { ok: true, locked: true });
      }
      delete obj.locked;
      const body = JSON.stringify(obj);
      await fsp.mkdir(storyDir(id), { recursive: true });
      const tmp = path.join(storyDir(id), 'story.json.tmp');
      await fsp.writeFile(tmp, body);
      await fsp.rename(tmp, path.join(storyDir(id), 'story.json'));
      return json(res, 200, { ok: true });
    }
    if (m === 'DELETE') {
      await fsp.rm(storyDir(id), { recursive: true, force: true });
      return json(res, 200, { ok: true });
    }
  }
  // 자료 올리기/지우기: /api/media/<storyId>/<mediaId>[/thumb]
  if (parts[1] === 'media') {
    const [sid, mid, sub] = [parts[2], parts[3], parts[4]];
    if (!ID.test(sid || '') || !ID.test(mid || '')) return fail(res, 400, 'bad id');
    if ((m === 'PUT' || m === 'DELETE') && (await lockedIds()).has(sid)) return fail(res, 403, LOCK_MSG);
    const base = path.join(mediaDir(sid), mid);
    if (m === 'PUT') {
      await fsp.mkdir(mediaDir(sid), { recursive: true });
      const target = sub === 'thumb' ? base + '.thumb' : base + '.bin';
      await new Promise((resolve, reject) => {
        const w = fs.createWriteStream(target + '.tmp');
        req.pipe(w);
        w.on('finish', resolve); w.on('error', reject); req.on('error', reject);
      });
      await fsp.rename(target + '.tmp', target);
      if (sub !== 'thumb') await fsp.writeFile(base + '.json', decodeURIComponent(req.headers['x-meta'] || '{}'));
      return json(res, 200, { ok: true });
    }
    if (m === 'DELETE') {
      for (const ext of ['.bin', '.json', '.thumb']) await fsp.rm(base + ext, { force: true });
      return json(res, 200, { ok: true });
    }
  }
  fail(res, 404, 'unknown api');
}

const server = http.createServer(async (req, res) => {
  try {
    if (!HOSTS.has(req.headers.host)) { res.writeHead(403); return res.end(); }
    if (req.method !== 'GET' && req.headers.origin && !ORIGINS.has(req.headers.origin)) { res.writeHead(403); return res.end(); }
    const url = new URL(req.url, URL_HOME);
    const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
    if (parts[0] === 'api') return await api(req, res, parts, url);
    if (parts[0] === 'media') { // /media/<storyId>/<mediaId>[/thumb]
      const [sid, mid, sub] = [parts[1], parts[2], parts[3]];
      if (!ID.test(sid || '') || !ID.test(mid || '')) { res.writeHead(400); return res.end(); }
      const base = path.join(mediaDir(sid), mid);
      let meta = {};
      try { meta = await readJson(base + '.json'); } catch {}
      if (sub === 'thumb' && fs.existsSync(base + '.thumb')) return sendFile(req, res, base + '.thumb', 'image/jpeg', 'max-age=31536000, immutable');
      return sendFile(req, res, base + '.bin', meta.type || 'application/octet-stream', 'max-age=31536000, immutable');
    }
    if (parts[0] === 'data') { res.writeHead(403); return res.end(); }
    const file = path.join(ROOT, path.normalize(parts.join('/') || 'index.html'));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    sendFile(req, res, file, TYPES[path.extname(file)] || 'application/octet-stream', 'no-cache');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, 500, String(e.message || e));
    else res.end();
  }
});

setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 20000);
const openBrowser = () => { if (process.argv.includes('--open')) exec(`start "" "${URL_HOME}"`); };
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { console.log('이미 실행 중입니다. 브라우저만 엽니다.'); openBrowser(); setTimeout(() => process.exit(0), 500); }
  else throw e;
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`빵또스토리 실행 중: ${URL_HOME}`);
  console.log(`방송 소스(브라우저 소스) 주소: ${URL_HOME}/#/stage`);
  console.log('이 창을 닫으면 종료됩니다.');
  openBrowser();
});
