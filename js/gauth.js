// 구글 로그인(드라이브 앱 전용 폴더 권한 drive.appdata 하나만).
// - 웹(사파리 · PC 브라우저): Google Identity Services 토큰 방식. 토큰은 이 탭(sessionStorage)에만 두고 약 1시간 뒤 다시 로그인한다.
// - 아이폰 앱: 앱 안 화면(app://)에서는 구글이 로그인 창을 막으므로, 아이폰의 안전한 로그인 창(ASWebAuthenticationSession)을 앱이 띄운다(ios/Atlas/GoogleLogin.swift).
//   한 번 로그인하면 앱이 키체인에 넣어 둔 열쇠로 조용히 새 토큰을 받는다.
// 클라이언트 ID는 비밀이 아닌 공개 값이다. 아래에 넣어 두면 사용자는 로그인만 하면 되고, 비어 있으면 설정에서 넣는다.
import { isNative, nativeCall } from './native.js';

const WEB_CLIENT_ID = '954915020108-3gjsav6f962dt48k52vutucssqhjde3q.apps.googleusercontent.com';
const IOS_CLIENT_ID = '954915020108-uo2lfpt42svcf3fjattvs6i94p6743tv.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const CID_KEY = isNative ? 'atlas-google-ios-client-id' : 'atlas-google-client-id';
const TOKEN_KEY = 'atlas-google-token';

export const builtInClientId = () => (isNative ? IOS_CLIENT_ID : WEB_CLIENT_ID);
export function getClientId() {
  try { return (localStorage.getItem(CID_KEY) || builtInClientId() || '').trim(); } catch (e) { return builtInClientId(); }
}
export function setClientId(id) {
  try { if (id.trim()) localStorage.setItem(CID_KEY, id.trim()); else localStorage.removeItem(CID_KEY); } catch (e) { /* 이번 한 번만 */ }
}

function readSaved() {
  try {
    const v = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null');
    return v && v.exp > Date.now() + 60000 ? v : null;
  } catch (e) { return null; }
}
function save(token, expiresIn) {
  try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + (expiresIn || 3600) * 1000 })); } catch (e) { /* 이번 동기화에는 쓴다 */ }
  return token;
}

/** 지금 쓸 수 있는 토큰. 아이폰 앱은 로그인해 둔 적이 있으면 조용히 새로 받는다(창 없음). 없으면 null */
export async function currentToken() {
  const s = readSaved();
  if (s) return s.token;
  if (!isNative || !getClientId()) return null;
  try {
    const r = await nativeCall('gToken', { clientId: getClientId() });
    return r && r.token ? save(r.token, r.expiresIn) : null;
  } catch (e) { return null; }
}

export async function signOut() {
  try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* 무시 */ }
  if (isNative) await nativeCall('gSignOut', {}).catch(() => {});
}

let gsi = null;
function loadGsi() {
  const ready = () => window.google && window.google.accounts && window.google.accounts.oauth2;
  gsi = gsi || new Promise((resolve, reject) => {
    if (ready()) return resolve(ready());
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    const fail = () => reject(new Error('구글 로그인 파일을 불러오지 못했어요(인터넷 · 콘텐츠 차단기 때문일 수 있어요)'));
    const timer = setTimeout(fail, 15000);
    s.onload = () => { clearTimeout(timer); ready() ? resolve(ready()) : reject(new Error('구글 로그인 준비에 실패했어요')); };
    s.onerror = () => { clearTimeout(timer); fail(); };
    document.head.appendChild(s);
  }).catch((e) => { gsi = null; throw e; });
  return gsi;
}
/** 로그인 파일을 미리 받아 둔다(버튼을 누른 순간 창이 바로 뜨도록) */
export function preloadGsi() { if (!isNative && getClientId()) loadGsi().catch(() => {}); }

/** 로그인 창을 띄워 토큰을 받는다. 버튼을 누른 직후에 불러야 창이 막히지 않는다 */
export async function signIn() {
  const cid = getClientId();
  if (!cid) throw new Error('먼저 구글 클라이언트 ID를 넣어 주세요');
  if (isNative) {
    const r = await nativeCall('gSignIn', { clientId: cid });
    if (!r || !r.token) throw new Error('로그인을 마치지 못했어요');
    return save(r.token, r.expiresIn);
  }
  const g = await loadGsi();
  return new Promise((resolve, reject) => {
    const client = g.initTokenClient({
      client_id: cid,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error === 'access_denied' ? '로그인 권한을 허용하지 않으셨어요' : `구글 로그인에 실패했어요(${r.error || '알 수 없음'}). 클라이언트 ID와 허용된 주소를 확인해 주세요`));
        resolve(save(r.access_token, r.expires_in));
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? '로그인 창을 닫으셨어요' : e.type === 'popup_failed_to_open' ? '로그인 창이 열리지 않았어요. 팝업 차단을 풀어 주세요' : `구글 로그인에 실패했어요(${e.type || e.message || '알 수 없음'})`)),
    });
    client.requestAccessToken({ prompt: '' });
  });
}
