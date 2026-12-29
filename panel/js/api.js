// Klient Supabase: logowanie Google, odczyt stronami, zapis. Sesja w localStorage tej przeglądarki.
export const STORE = 'gaze-panel-session';
const FLOW = 'gaze-panel-login', PAGE = 1000;
let conf, session = null, refreshing = null;
export class ApiError extends Error { constructor(message, code) { super(message); this.code = code; } }

export async function connect() {
  conf = await (await fetch('config.json')).json();
  reload(); return !!session;
}
function keep(d) {
  session = d && {access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000, id: d.user.id, email: d.user.email};
  if (session) localStorage.setItem(STORE, JSON.stringify(session)); else localStorage.removeItem(STORE);
}
export const who = () => session;
async function http(path, {method = 'GET', body, headers = {}, token} = {}) {
  let r;
  try {
    r = await fetch(conf.url + path, {method, signal: AbortSignal.timeout(30000), body: body === undefined ? undefined : JSON.stringify(body),
      headers: {apikey: conf.key, 'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token}), ...headers}});
  } catch { throw new ApiError('Brak połączenia z bazą. Sprawdź internet.', 0); }
  const t = await r.text(), d = t ? JSON.parse(t) : null;
  if (!r.ok) throw new ApiError(d?.message || d?.msg || d?.error_description || 'Błąd bazy ' + r.status, r.status);
  return d;
}
/** Sesję mogło zapisać okno logowania. */
export function reload() { try { session = JSON.parse(localStorage.getItem(STORE)); } catch { session = null; } }
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Adres logowania Google. Sekret jednorazowy zostaje w tej przeglądarce, więc przejęty kod z adresu jest bezużyteczny. */
export async function loginUrl(popup) {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  localStorage.setItem(FLOW, JSON.stringify({verifier, popup}));
  return conf.url + '/auth/v1/authorize?' + new URLSearchParams({provider: 'google', redirect_to: location.origin + location.pathname, code_challenge: b64(hash), code_challenge_method: 's256', prompt: 'select_account'});
}
/** Powrót z Google: `null` = zwykłe otwarcie, inaczej {popup} albo błąd. */
export async function finishLogin() {
  const q = new URLSearchParams(location.search), code = q.get('code'), bad = q.get('error_description') || q.get('error');
  if (!code && !bad) return null;
  let flow; try { flow = JSON.parse(localStorage.getItem(FLOW)); } catch { flow = null; }
  localStorage.removeItem(FLOW); history.replaceState(null, '', location.pathname);
  if (bad || !flow) throw new ApiError(bad ? 'Logowanie nie powiodło się: ' + bad : 'Logowanie trzeba zacząć w tej samej przeglądarce.', 400);
  keep(await http('/auth/v1/token?grant_type=pkce', {method: 'POST', body: {auth_code: code, code_verifier: flow.verifier}}));
  return {popup: flow.popup};
}
export async function logout() { const t = session?.access; keep(null); if (t) await http('/auth/v1/logout?scope=local', {method: 'POST', token: t}).catch(() => {}); }
// Token odświeżania jest jednorazowy: równoległe zapytania czekają na jedno odświeżenie.
function refresh() {
  return refreshing ||= http('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: session.refresh}})
    .then(keep, e => { if (e.code === 400 || e.code === 401) { keep(null); throw new ApiError('Sesja wygasła. Zaloguj się ponownie.', 401); } throw e; })
    .finally(() => { refreshing = null; });
}
async function rest(path, o = {}) {
  if (!session) throw new ApiError('Sesja wygasła. Zaloguj się ponownie.', 401);
  if (session.until - 60000 < Date.now()) await refresh();
  try { return await http('/rest/v1/' + path, {...o, token: session.access}); }
  catch (e) { if (e.code !== 401) throw e; await refresh(); return http('/rest/v1/' + path, {...o, token: session.access}); }
}
/** Wszystkie wiersze; `query` musi mieć stałą kolejność. */
export async function all(query) {
  const out = [];
  for (;;) { const p = await rest(`${query}&limit=${PAGE}&offset=${out.length}`); out.push(...p); if (p.length < PAGE) return out; }
}
/** Najwyżej `n` wierszy. */
export const some = (query, n) => rest(`${query}&limit=${n}`);
export const rpc = (name, body = {}) => rest('rpc/' + name, {method: 'POST', body});
