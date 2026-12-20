// 구글 드라이브 「앱 전용 데이터 폴더」(appDataFolder) 읽기 · 쓰기. 이 폴더는 이 앱만 보고, 내 드라이브 파일 목록에는 나타나지 않는다.
// 권한은 drive.appdata 하나뿐이라 드라이브의 다른 파일은 읽거나 바꿀 수 없다. (영어 서재 src/lib/gdrive.ts와 같은 방식)
const API = 'https://www.googleapis.com/drive/v3';
const UP = 'https://www.googleapis.com/upload/drive/v3';

/** 로그인이 풀렸거나(토큰 만료) 권한이 없을 때 */
export class AuthError extends Error {}

export class Drive {
  constructor(token) { this.token = token; }

  async req(url, init = {}) {
    let r;
    try {
      r = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${this.token}` } });
    } catch (e) {
      throw new Error('구글 드라이브에 연결하지 못했어요. 인터넷 연결을 확인해 주세요');
    }
    if (r.status === 401) throw new AuthError('로그인이 만료됐어요. 다시 로그인해 주세요');
    if (r.status === 403) {
      const body = await r.text().catch(() => '');
      if (/insufficientPermissions|insufficient/i.test(body)) throw new AuthError('드라이브 권한이 없어요. 로그인할 때 「앱 데이터 저장」 권한을 허용해 주세요');
      if (/rateLimit|userRateLimit|quota/i.test(body)) throw new Error('구글 드라이브 요청이 너무 많아요. 잠시 뒤에 다시 해 보세요');
      throw new Error('구글 드라이브가 요청을 거절했어요(403)');
    }
    if (r.status === 404) throw new Error('드라이브에서 파일을 찾지 못했어요');
    if (!r.ok) throw new Error(`구글 드라이브 오류(${r.status})`);
    return r;
  }

  async about() {
    const j = await (await this.req(`${API}/about?fields=user(emailAddress)`)).json();
    return (j.user && j.user.emailAddress) || '';
  }

  /** 앱 전용 폴더의 파일 목록 [{ id, name, size }] */
  async list() {
    const out = [];
    let page = '';
    do {
      const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,size)' });
      if (page) q.set('pageToken', page);
      const j = await (await this.req(`${API}/files?${q}`)).json();
      out.push(...(j.files || []));
      page = j.nextPageToken || '';
    } while (page);
    return out;
  }

  async download(id) { return (await this.req(`${API}/files/${encodeURIComponent(id)}?alt=media`)).arrayBuffer(); }
  async downloadJson(id) { return JSON.parse(await (await this.req(`${API}/files/${encodeURIComponent(id)}?alt=media`)).text()); }

  /** 올리기(id를 주면 그 파일을 덮어쓴다). 이어 올리기 방식이라 큰 사진도 된다. 파일 id를 돌려준다 */
  async upload(name, data, existingId) {
    const type = data.type || 'application/octet-stream';
    const start = await this.req(existingId ? `${UP}/files/${encodeURIComponent(existingId)}?uploadType=resumable` : `${UP}/files?uploadType=resumable`, {
      method: existingId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(data.size) },
      body: JSON.stringify(existingId ? {} : { name, parents: ['appDataFolder'] }),
    });
    const loc = start.headers.get('Location');
    if (!loc) throw new Error('드라이브 업로드 주소를 받지 못했어요');
    const done = await this.req(loc, { method: 'PUT', headers: { 'Content-Type': type }, body: data });
    const j = await done.json().catch(() => ({}));
    return j.id || existingId || '';
  }

  async remove(id) { await this.req(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
}
