// 빵또스토리 로컬 서버 (이 PC에서만 접속 가능)
// - 사이트 파일 제공
// - 이야기·자료를 data 폴더에 저장
// - 진행 화면(스트리머)의 조작을 방송 소스(OBS/FreecShot 브라우저 소스)로 중계
// - 공유 주소를 켜면(cloudflared 임시 터널) 다른 스트리머의 방송 소스도 비밀 key로 방송 화면만 볼 수 있다
const http = require('http');
const https = require('https');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { exec, spawn } = require('child_process');

const PORT = +process.env.PORT || 7890;
const ROOT = __dirname;
const DATA = path.join(ROOT, 'data');
const URL_HOME = `http://localhost:${PORT}`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
const ID = /^[a-z0-9]{6,40}$/i;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);

const clients = new Set(); // { res, role, cid } — 이 PC의 실시간 연결(SSE)
let lastState = null;

// ---- 다른 스트리머에게 방송 화면 나눠 주기 ----
// localhost 주소는 그 주소를 연 PC 자신을 가리키므로 다른 스트리머에게 보내도 열리지 않는다.
// 그래서 cloudflared 임시 터널로 https 주소를 하나 만들고, 그 주소로 들어온 요청에는
// 방송 화면에 필요한 것(사이트 파일, 진행 신호 받기, 진행 중인 이야기와 자료 읽기)만 허락한다.
const CF_EXE = path.join(ROOT, 'cloudflared.exe');
const CF_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe';
const tunnel = { state: 'off', host: '', key: '', pct: 0, error: '', proc: null }; // state: off | downloading | starting | on | error
const shareUrl = () => (tunnel.state === 'on' ? `https://${tunnel.host}/?k=${tunnel.key}#/stage` : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 임시 터널(trycloudflare)은 SSE(이벤트 스트림)를 전달하지 않는다. 그래서 바깥 방송 소스는
// '긴 폴링'으로 진행 신호를 받아 간다: 새 신호가 생길 때까지 요청을 붙잡아 두었다가 바로 돌려준다.
const POLL_TYPES = new Set(['state', 'fx', 'vseek', 'sfx']); // 방송 화면에 필요한 신호만
const pollLog = []; // { seq, msg, except }
let seq = 0;
const pollers = new Map(); // cid → { seen, wait }
const remoteCount = () => pollers.size;
const tunnelInfo = () => ({ state: tunnel.state, url: shareUrl(), pct: tunnel.pct, error: tunnel.error, viewers: remoteCount() });
function logForPollers(msg, except) {
  if (!pollers.size || !POLL_TYPES.has(msg?.t)) return;
  pollLog.push({ seq: ++seq, msg, except });
  if (pollLog.length > 300) pollLog.shift();
  for (const [cid, p] of pollers) if (cid !== except) p.wait?.();
}
// 한동안 다시 오지 않은 바깥 방송 소스는 연결 끊김으로 본다
setInterval(() => {
  let changed = false;
  for (const [cid, p] of pollers) if (!p.wait && Date.now() - p.seen > 45000) { pollers.delete(cid); changed = true; }
  if (changed) presence();
}, 10000);

function download(url, file, onPct, redirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'bbangtto-story' }, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).href, file, onPct, redirects - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const total = +res.headers['content-length'] || 0;
      let got = 0;
      const w = fs.createWriteStream(file + '.tmp');
      res.on('data', (c) => { got += c.length; if (total) onPct(Math.floor((got / total) * 100)); });
      res.pipe(w);
      w.on('finish', () => fs.rename(file + '.tmp', file, (e) => (e ? reject(e) : resolve())));
      w.on('error', reject);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    req.on('error', reject);
  });
}

// 바깥(터널)에서 연결된 방송 소스를 모두 끊는다. 끊기 전에 화면을 비우게 해서 상대 방송에 마지막 장면이 남지 않게 한다.
function dropRemote() {
  for (const p of pollers.values()) p.wait?.([{ t: 'state', idle: true }]);
  pollers.clear();
  pollLog.length = 0;
  presence();
}

// 터널 주소가 실제로 인터넷에서 열릴 때까지 기다린다.
// 너무 일찍 주소를 알려 주면, 받은 사람의 인터넷(통신사 DNS)이 '없는 주소'라고 한동안 기억해 버려서 화면이 안 뜬다.
function dohA(host) { // 클라우드플레어 DNS에 직접 물어본다(내 통신사 DNS에는 묻지 않음)
  return new Promise((resolve, reject) => {
    const req = https.get(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, timeout: 5000 }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => { try { resolve(JSON.parse(s).Answer?.find((a) => a.type === 1)?.data || ''); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
function probe(host, ip) {
  return new Promise((resolve) => {
    const req = https.get({ host: ip, servername: host, path: '/index.html', headers: { Host: host }, timeout: 8000 }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(0));
  });
}
async function waitReachable(host, proc) {
  const t0 = Date.now();
  const alive = () => tunnel.proc === proc && Date.now() - t0 < 120000;
  // 1) DNS를 거치지 않고 trycloudflare 서버(같은 주소)로 바로 찔러서 터널이 붙었는지 본다.
  //    아직 없는 이름을 DNS에 물으면 '없음'이 60초 동안 기억되므로, 터널이 붙은 뒤에만 DNS에 묻는다.
  let edge = '';
  try { edge = (await require('dns').promises.resolve4('trycloudflare.com'))[0]; } catch {}
  if (edge) while (alive() && (await probe(host, edge)) !== 200) await sleep(1500);
  // 2) 이름(DNS)이 인터넷에 퍼졌는지 클라우드플레어 DNS에 확인한다
  let dohWorks = false;
  while (alive()) {
    try {
      const ip = await dohA(host);
      dohWorks = true;
      if (ip && (await probe(host, ip)) === 200) return true;
    } catch {
      if (!dohWorks && Date.now() - t0 > 20000) return true; // DNS 확인 자체가 막힌 인터넷이면 충분히 기다린 뒤 그냥 알려 준다
    }
    await sleep(3000);
  }
  return false;
}

function stopTunnel(error = '') {
  const p = tunnel.proc;
  tunnel.proc = null;
  dropRemote(); // 터널이 살아 있을 때 '화면 비우기'를 먼저 보내고
  if (p) setTimeout(() => { try { p.kill(); } catch {} }, 1500); // 전달될 시간을 준 뒤 끊는다
  Object.assign(tunnel, { state: error ? 'error' : 'off', error, host: '', key: '', pct: 0 });
}

async function startTunnel() {
  if (['downloading', 'starting', 'on'].includes(tunnel.state)) return;
  tunnel.error = '';
  if (!fs.existsSync(CF_EXE)) {
    Object.assign(tunnel, { state: 'downloading', pct: 0 });
    try { await download(CF_URL, CF_EXE, (p) => { tunnel.pct = p; }); }
    catch (e) { return stopTunnel('공유 도구(cloudflared)를 받지 못했습니다: ' + e.message); }
  }
  Object.assign(tunnel, { state: 'starting', key: crypto.randomBytes(18).toString('base64url') });
  let proc;
  try { proc = spawn(CF_EXE, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], { windowsHide: true }); }
  catch (e) { return stopTunnel('공유 도구를 실행하지 못했습니다: ' + e.message); }
  tunnel.proc = proc;
  let log = '';
  const timer = setTimeout(() => { if (tunnel.proc === proc && tunnel.state === 'starting') stopTunnel('공유 주소를 만들지 못했습니다(시간 초과). 잠시 뒤 다시 시도해 주세요.'); }, 45000);
  const onData = (buf) => {
    log = (log + buf.toString()).slice(-8000);
    if (tunnel.proc !== proc || tunnel.state !== 'starting' || tunnel.host) return;
    const m = /https:\/\/((?!api\.)[a-z0-9-]+\.trycloudflare\.com)/i.exec(log);
    if (!m) return;
    clearTimeout(timer);
    tunnel.host = m[1].toLowerCase();
    waitReachable(tunnel.host, proc).then((ok) => {
      if (tunnel.proc !== proc) return;
      if (!ok) return stopTunnel('공유 주소가 인터넷에 열리지 않았습니다. 잠시 뒤 다시 시도해 주세요.');
      tunnel.state = 'on';
      console.log(`다른 스트리머용 방송 소스 주소: ${shareUrl()}`);
    });
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('error', (e) => { clearTimeout(timer); if (tunnel.proc === proc) stopTunnel('공유 도구를 실행하지 못했습니다: ' + e.message); });
  proc.on('exit', () => {
    clearTimeout(timer);
    if (tunnel.proc !== proc) return;
    const why = /error|failed|429|too many/i.exec(log) ? '공유 주소를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.' : '공유 연결이 끊겼습니다. 다시 켜 주세요.';
    console.log('cloudflared 종료:\n' + log.slice(-1500));
    stopTunnel(why);
  });
}
process.on('exit', () => { try { tunnel.proc?.kill(); } catch {} });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => process.exit(0));

const cookieKey = (req) => /(?:^|;\s*)bk=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || '';
const sameKey = (a) => {
  if (!tunnel.key || !a) return false;
  const x = Buffer.from(a), y = Buffer.from(tunnel.key);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const SITE_FILE = /^(?:index\.html|css\/[\w.-]+\.css|js\/[\w.-]+\.js)$/;

// 터널로 들어온 요청에서 허락할 것만 고른다. 허락하면 true.
function remoteAllowed(req, res, parts, url) {
  if (!tunnel.host || (req.headers.host || '').toLowerCase() !== tunnel.host) return false;
  if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `https://${tunnel.host}`) return false;
  const rel = parts.join('/') || 'index.html';
  if (req.method === 'GET' && SITE_FILE.test(rel)) { // 프로그램 화면 파일은 공개해도 된다(깃허브에도 올라가 있음)
    if (rel === 'index.html' && sameKey(url.searchParams.get('k')))
      res.setHeader('Set-Cookie', `bk=${tunnel.key}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`);
    return true;
  }
  if (!sameKey(cookieKey(req)) && !sameKey(url.searchParams.get('k'))) return false;
  const live = lastState && !lastState.idle ? lastState.storyId : null; // 지금 방송 중인 이야기만 읽을 수 있다
  if (parts[0] === 'api') {
    if (req.method === 'GET' && (parts[1] === 'poll' || parts[1] === 'themes') && parts.length === 2) return true;
    if (req.method === 'POST' && parts[1] === 'msg' && parts.length === 2) return true;
    return req.method === 'GET' && parts[1] === 'stories' && !!live && parts[2] === live && (parts.length === 3 || (parts.length === 4 && parts[3] === 'media'));
  }
  return req.method === 'GET' && parts[0] === 'media' && !!live && parts[1] === live;
}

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
  logForPollers(msg, exceptCid);
}
const presence = () => push({ t: 'presence', stages: [...clients].filter((c) => c.role === 'stage').length + remoteCount(), remote: remoteCount() });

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
    if (req.remote) {
      // 바깥 방송 소스가 보낼 수 있는 건 영상 재생 위치뿐이고, 이 PC에 방송 소스가 없을 때만 진행 화면에 전한다
      if (msg?.t === 'vstat' && ![...clients].some((c) => c.role === 'stage')) push(msg, from);
      return json(res, 200, { ok: true });
    }
    if (msg?.t === 'closing') {
      // 진행 화면 탭이 닫혔다. 새로고침이면 곧 다시 붙으니 잠깐 기다렸다가, 진행 화면이 하나도 없으면 방송을 끈다.
      setTimeout(() => {
        const consoles = [...clients].filter((c) => c.role === 'console' && c.cid !== from);
        if (!consoles.length && lastState && !lastState.idle) { lastState = { t: 'state', idle: true }; push(lastState); }
      }, 6000);
      return json(res, 200, { ok: true });
    }
    if (msg?.t === 'state') lastState = msg;
    push(msg, from);
    return json(res, 200, { ok: true });
  }
  // 바깥 방송 소스의 진행 신호 받기(긴 폴링): /api/poll?cid=..&since=<마지막으로 받은 번호>
  if (parts[1] === 'poll' && m === 'GET') {
    const cid = (url.searchParams.get('cid') || '').slice(0, 40);
    if (!cid) return fail(res, 400, 'no cid');
    const raw = url.searchParams.get('since');
    const first = raw === null || raw === '' || !Number.isFinite(+raw);
    const since = first ? 0 : +raw;
    let p = pollers.get(cid);
    const fresh = !p;
    if (fresh) pollers.set(cid, (p = { seen: Date.now(), wait: null }));
    p.seen = Date.now();
    p.wait?.([]); // 같은 소스의 이전 요청이 아직 걸려 있으면 비워서 돌려보낸다
    if (fresh) presence(); // 진행 화면이 이걸 보고 현재 상태를 다시 보내 준다
    const reply = (msgs) => { if (!res.writableEnded && !res.destroyed) json(res, 200, { seq, msgs }); };
    // 처음이거나 너무 오래 못 받았으면 마지막 상태부터 다시 맞춘다
    if (first || since > seq || (pollLog.length && since < pollLog[0].seq - 1)) return reply(lastState ? [lastState] : []);
    const pick = () => pollLog.filter((e) => e.seq > since && e.except !== cid).map((e) => e.msg);
    if (pick().length) return reply(pick());
    const done = (msgs) => { clearTimeout(timer); if (p.wait === done) p.wait = null; p.seen = Date.now(); reply(msgs || pick()); };
    const timer = setTimeout(() => done([]), 25000);
    p.wait = done;
    req.on('close', () => { if (p.wait === done) { clearTimeout(timer); p.wait = null; } });
    return;
  }
  // 다른 스트리머용 방송 소스 공유 주소 켜기/끄기
  if (parts[1] === 'tunnel') {
    if (m === 'POST') startTunnel().catch((e) => stopTunnel(String(e.message || e)));
    if (m === 'DELETE') stopTunnel();
    return json(res, 200, tunnelInfo());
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
    // 이 PC에서 연 요청인지, 공유 주소(터널)로 바깥에서 들어온 요청인지 구분한다
    const local = HOSTS.has(req.headers.host) && !req.headers['cf-ray'] && !req.headers['cf-connecting-ip'];
    const url = new URL(req.url, URL_HOME);
    const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
    if (local) {
      if (req.method !== 'GET' && req.headers.origin && !ORIGINS.has(req.headers.origin)) { res.writeHead(403); return res.end(); }
    } else {
      if (!remoteAllowed(req, res, parts, url)) { res.removeHeader('Set-Cookie'); res.writeHead(403); return res.end(); }
      req.remote = true;
    }
    if (parts[0] === 'api') return await api(req, res, parts, url);
    if (parts[0] === 'media') { // /media/<storyId>/<mediaId>[/thumb]
      const [sid, mid, sub] = [parts[1], parts[2], parts[3]];
      if (!ID.test(sid || '') || !ID.test(mid || '')) { res.writeHead(400); return res.end(); }
      const base = path.join(mediaDir(sid), mid);
      let meta = {};
      try { meta = await readJson(base + '.json'); } catch {}
      const cache = (req.remote ? 'private, ' : '') + 'max-age=31536000, immutable';
      if (sub === 'thumb' && fs.existsSync(base + '.thumb')) return sendFile(req, res, base + '.thumb', 'image/jpeg', cache);
      return sendFile(req, res, base + '.bin', meta.type || 'application/octet-stream', cache);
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
