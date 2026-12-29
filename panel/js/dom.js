// Budowanie HTML. Wszystko wstawiane przez ${} jest traktowane jak tekst (treść pochodzi z obcych stron); wyjątek: raw().
const ESC = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
class Raw { constructor(s) { this.s = s; } }
/** Tylko dla naszego stałego HTML. */
export const raw = s => new Raw(s);
const text = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(text).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]);
export const part = (s, ...v) => raw(s.reduce((a, t, i) => a + text(v[i - 1]) + t));
/** Jeden element z szablonu. */
export function h(s, ...v) { const t = document.createElement('template'); t.innerHTML = part(s, ...v).s.trim(); return t.content.firstChild; }
export const option = (value, label) => part`<option value="${value}">${label}</option>`;
export const $ = (s, root = document) => root.querySelector(s);
/** Adres do `href`: tylko http(s), inaczej nic. */
export const web = u => /^https?:\/\//.test(u || '') ? u : null;
