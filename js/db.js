// 이야기와 자료는 이 PC의 빵또스토리 폴더(data)에 저장된다. 로컬 서버(server.cjs)와 통신한다.
async function call(url, opt) {
  const r = await fetch(url, opt);
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error(`저장소 오류 (${r.status})`);
  return r.json();
}

export const db = {
  async listStories() { return ((await call('/api/stories')) || []).sort((a, b) => b.updatedAt - a.updatedAt); },
  getStory(id) { return call('/api/stories/' + id); },
  async putStory(s) {
    s.updatedAt = Date.now();
    await call('/api/stories/' + s.id, { method: 'PUT', body: JSON.stringify(s) });
    return s;
  },
  deleteStory(id) { return call('/api/stories/' + id, { method: 'DELETE' }); },
  async listMedia(storyId) { return (await call(`/api/stories/${storyId}/media`)) || []; },
  // rec: 메타 정보, blob: 원본 파일, thumb: 작은 미리보기(선택)
  async putMedia(rec, blob, thumb) {
    const meta = { ...rec, hasThumb: !!thumb };
    await call(`/api/media/${rec.storyId}/${rec.id}`, { method: 'PUT', body: blob, headers: { 'X-Meta': encodeURIComponent(JSON.stringify(meta)) } });
    if (thumb) await call(`/api/media/${rec.storyId}/${rec.id}/thumb`, { method: 'PUT', body: thumb });
    return meta;
  },
  async listThemes() { return (await call('/api/themes')) || []; },
  async saveThemes(list) {
    const r = await call('/api/themes', { method: 'PUT', body: JSON.stringify(list) });
    if (!r) throw new Error('테마를 저장하려면 ‘빵또스토리 실행’ 창을 닫았다가 다시 실행해 주세요.');
  },
  deleteMedia(storyId, id) { return call(`/api/media/${storyId}/${id}`, { method: 'DELETE' }); },
};

export const mediaUrl = (storyId, id) => `/media/${storyId}/${id}`;
export const thumbUrl = (storyId, id) => `/media/${storyId}/${id}/thumb`;
