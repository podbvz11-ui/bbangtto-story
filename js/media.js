import { db, mediaUrl, thumbUrl } from './db.js';
import { uid } from './util.js';
import { makeZip, readZip } from './zip.js';

const EXT = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'],
  video: ['mp4', 'webm', 'mov', 'mkv'],
};
export const ACCEPT = { image: 'image/*', audio: 'audio/*', video: 'video/*', any: 'image/*,audio/*,video/*' };

export function kindOf(file) {
  const t = (file.type || '').split('/')[0];
  if (EXT[t]) return t;
  const ext = (file.name || '').split('.').pop().toLowerCase();
  return Object.keys(EXT).find((k) => EXT[k].includes(ext)) || null;
}

function canvasThumb(src, w, h) {
  const s = Math.min(1, 400 / w);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
}

async function probe(kind, blob) {
  const url = URL.createObjectURL(blob);
  try {
    if (kind === 'image') {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { w: img.naturalWidth, h: img.naturalHeight, thumb: await canvasThumb(img, img.naturalWidth, img.naturalHeight) };
    }
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.preload = 'auto'; el.muted = true; el.src = url;
    await new Promise((res, rej) => { el.onloadedmetadata = res; el.onerror = () => rej(new Error('읽을 수 없는 파일')); });
    const out = { duration: isFinite(el.duration) ? el.duration : 0 };
    if (kind === 'video') {
      out.w = el.videoWidth || 1920; out.h = el.videoHeight || 1080;
      try {
        el.currentTime = Math.min(1, out.duration / 2);
        await new Promise((res) => { el.onseeked = res; setTimeout(res, 2500); });
        out.thumb = await canvasThumb(el, out.w, out.h);
      } catch {}
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

// 한 이야기의 자료(이미지·소리·영상) 목록과 주소
export class MediaStore {
  constructor(storyId) { this.storyId = storyId; this.map = new Map(); }
  async load() {
    const list = await db.listMedia(this.storyId);
    this.map = new Map(list.map((m) => [m.id, m]));
    return this;
  }
  get(id) { return this.map.get(id); }
  list(kind) { return [...this.map.values()].filter((m) => !kind || m.kind === kind).sort((a, b) => a.addedAt - b.addedAt); }
  url(id) { return this.map.has(id) ? mediaUrl(this.storyId, id) : ''; }
  thumb(id) {
    const m = this.map.get(id);
    if (!m) return '';
    return m.hasThumb ? thumbUrl(this.storyId, id) : m.kind === 'image' ? this.url(id) : '';
  }
  async add(file, name) {
    const kind = kindOf(file);
    if (!kind) throw new Error('지원하지 않는 파일: ' + (file.name || ''));
    const { thumb, ...meta } = await probe(kind, file);
    const rec = { id: uid(), storyId: this.storyId, kind, name: name || file.name || '붙여넣은 이미지', type: file.type, size: file.size, addedAt: Date.now(), ...meta };
    const saved = await db.putMedia(rec, file, thumb);
    this.map.set(rec.id, saved);
    return saved;
  }
  async remove(id) {
    await db.deleteMedia(this.storyId, id);
    this.map.delete(id);
  }
  dispose() {}
}

const getBlob = async (url) => (await fetch(url)).blob();

export async function exportStory(story) {
  const list = await db.listMedia(story.id);
  const files = [];
  const meta = [];
  for (const m of list) {
    const ext = (m.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin';
    const file = `media/${m.id}.${ext}`;
    files.push({ name: file, blob: await getBlob(mediaUrl(story.id, m.id)) });
    if (m.hasThumb) files.push({ name: `thumb/${m.id}.jpg`, blob: await getBlob(thumbUrl(story.id, m.id)) });
    meta.push({ ...m, file });
  }
  // 내가 만든 테마를 쓰는 이야기는 테마도 함께 담는다
  const theme = story.theme?.startsWith('custom:') ? (await db.listThemes()).find((t) => 'custom:' + t.id === story.theme) : null;
  files.unshift({ name: 'story.json', blob: new Blob([JSON.stringify({ app: 'bbangtto-story', version: 1, story, media: meta, theme })]) });
  return makeZip(files);
}

export async function importStory(zipBlob) {
  const files = new Map((await readZip(zipBlob)).map((f) => [f.name, f.blob]));
  if (!files.has('story.json')) throw new Error('빵또스토리 파일이 아닙니다');
  const data = JSON.parse(await files.get('story.json').text());
  if (data.app !== 'bbangtto-story') throw new Error('빵또스토리 파일이 아닙니다');
  const idMap = new Map();
  const storyId = uid();
  for (const m of data.media) {
    const blob = files.get(m.file);
    if (!blob) continue;
    const id = uid();
    idMap.set(m.id, id);
    const { file, hasThumb, ...rest } = m;
    await db.putMedia({ ...rest, id, storyId }, blob, (hasThumb && files.get(`thumb/${m.id}.jpg`)) || null);
  }
  if (data.theme?.id) {
    const themes = await db.listThemes();
    if (!themes.some((t) => t.id === data.theme.id)) await db.saveThemes([...themes, data.theme]).catch(() => {});
  }
  const story = data.story;
  story.id = storyId;
  story.createdAt = Date.now();
  for (const sc of story.scenes) {
    sc.media = (sc.media || []).map((id) => idMap.get(id)).filter(Boolean);
    if (sc.bgm?.id) sc.bgm.id = idMap.get(sc.bgm.id) || null;
    if (sc.sfx) sc.sfx = idMap.get(sc.sfx) || null;
  }
  await db.putStory(story);
  return story;
}
