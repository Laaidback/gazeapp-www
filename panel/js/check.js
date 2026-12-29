// Które zdjęcia już się nie wczytują. Przeglądarka próbuje je pobrać w tle, tak jak zrobi to aplikacja.
// Uwaga: <img> nie mówi, czemu się nie udało. „Nie działa” dopiero po dwóch próbach; długa cisza = nie wiadomo.
// Wikimedia przy wielu zdjęciach odmawia (429), choć plik jest, więc tam pytamy o kod odpowiedzi.
const KEEP_OK_MS = 3 * 86400e3, STORE = 'gaze-panel-photos';
const ASKS = /(^|\.)wikimedia\.org$/;

export function makeChecker({load, head, wait = ms => new Promise(r => setTimeout(r, ms)), now = Date.now, store = null, parallel = 4, gap = 250, onChange = () => {}}) {
  const seen = new Map(Object.entries(read())), queue = [], busy = new Set(), queued = new Set();
  let running = 0;
  function read() { try { return JSON.parse(store?.getItem(STORE)) || {}; } catch { return {}; } }
  function save() { try { store?.setItem(STORE, JSON.stringify(Object.fromEntries([...seen].filter(([, v]) => v.s === 'ok')))); } catch { /* pełna pamięć: sprawdzimy ponownie */ } }
  const status = url => { const v = seen.get(url); return v && (v.s !== 'ok' || now() - v.t < KEEP_OK_MS) ? v.s : undefined; };
  function set(url, s) { seen.set(url, {s, t: now()}); save(); onChange(url, s); }
  const host = url => { try { return new URL(url).hostname; } catch { return ''; } };
  async function test(url) {
    let r = await load(url);
    if (r === 'error') { await wait(1500); r = await load(url); }
    if (r !== 'error') return r === 'ok' ? 'ok' : 'unknown';
    if (!ASKS.test(host(url))) return 'dead';
    const code = await head(url).catch(() => 0);
    return code === 404 || code === 410 ? 'dead' : 'unknown';
  }
  function next() {
    while (running < parallel) {
      const i = queue.findIndex(u => !busy.has(host(u)));
      if (i < 0) return;
      const url = queue.splice(i, 1)[0], h = host(url);
      running++; busy.add(h);
      test(url).catch(() => 'unknown').then(s => { queued.delete(url); set(url, s); return wait(gap); }).then(() => { running--; busy.delete(h); next(); });
    }
  }
  return {status, set, left: () => queued.size, add(urls) { for (const u of urls) if (u && status(u) === undefined && !queued.has(u)) { queued.add(u); queue.push(u); } next(); }};
}

/** Wczytanie w przeglądarce: ok / error / timeout. Bez sieci zawsze „timeout”, żeby brak internetu nie był alarmem. */
export const loadInBrowser = url => new Promise(done => {
  if (!navigator.onLine) return done('timeout');
  const i = new Image(), t = setTimeout(() => { i.src = ''; done('timeout'); }, 25000);
  i.referrerPolicy = 'no-referrer';
  i.onload = () => { clearTimeout(t); done('ok'); };
  i.onerror = () => { clearTimeout(t); done(navigator.onLine ? 'error' : 'timeout'); };
  i.src = url;
});
export const headInBrowser = async url => (await fetch(url, {method: 'HEAD', referrerPolicy: 'no-referrer'})).status;
