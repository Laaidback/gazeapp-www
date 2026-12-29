// Adres filmu → odtwarzacz. Czyste reguły, testy w `tests/film.test.mjs`. Platformy jak `FilmPlatform` w aplikacji.
const NAMES = [['TikTok', 'tiktok.com'], ['YouTube', 'youtube.com', 'youtu.be'], ['Instagram', 'instagram.com'], ['Facebook', 'facebook.com', 'fb.watch'], ['Vimeo', 'vimeo.com']];
const parse = u => { try { const x = new URL(u); return x.protocol === 'https:' ? x : null; } catch { return null; } };
const hostOf = u => parse(u)?.hostname.replace(/^www\./, '') || '';
export const platform = url => { const h = hostOf(url); return NAMES.find(([, ...d]) => d.some(x => h === x || h.endsWith('.' + x)))?.[0] || h; };

/** Adres do ramki albo null, gdy platforma nie daje odtwarzacza (wtedy zostaje link). */
export function embed(url) {
  const u = parse(url), h = hostOf(url), p = u?.pathname || '', id = '[A-Za-z0-9_-]+'; let m;
  if (h === 'youtu.be' || h.endsWith('youtube.com')) {
    m = h === 'youtu.be' ? p.match(new RegExp(`^/(${id})`)) : p === '/watch' ? [0, u.searchParams.get('v') || ''] : p.match(new RegExp(`^/(?:shorts|embed|live)/(${id})`));
    return m && new RegExp(`^${id}$`).test(m[1]) ? `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&mute=1&rel=0` : null;
  }
  if (h === 'vimeo.com' && (m = p.match(/^\/(\d+)(?:\/([a-z0-9]+))?/))) return `https://player.vimeo.com/video/${m[1]}?autoplay=1&muted=1${m[2] ? '&h=' + m[2] : ''}`;
  if (h.endsWith('tiktok.com') && (m = p.match(/\/video\/(\d+)/))) return `https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&rel=0`;
  if (h.endsWith('instagram.com') && (m = p.match(new RegExp(`/(reels?|p|tv)/(${id})`)))) return `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed/`;
  return null;
}
/** Film do zapisu: puste pola znikają, bo aplikacja nie przyjmuje pustych wartości złego typu. */
export function tidyFilm({url, author, vertical, seconds}) {
  const out = {url: url.trim(), vertical: !!vertical}; if (author?.trim()) out.author = author.trim();
  if (Number.isInteger(+seconds) && +seconds > 0) out.seconds = +seconds; return out;
}
/** Bez śledzących dopisków; YouTube potrzebuje `v`. */
export function cleanUrl(url) {
  const u = parse(url.trim()); if (!u) return null;
  const v = u.searchParams.get('v'), h = u.hostname; u.search = h.endsWith('youtube.com') && v ? '?v=' + v : /instagram|tiktok|youtu\.be|youtube|vimeo/.test(h) ? '' : u.search; u.hash = ''; return u.href;
}
export const length = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : null;
/** Shorts, TikTok i Instagram są zwykle pionowe. */
export const looksVertical = url => /\/shorts\/|tiktok\.com|instagram\.com\/reels?\//.test(url);
