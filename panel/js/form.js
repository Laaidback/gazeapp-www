import {h, option, web} from './dom.js';
import {day, same} from './model.js';
import * as store from './store.js';
export const TOPICS = {contemporary: 'Sztuka współczesna', history: 'Historia', photography: 'Fotografia', design: 'Design', science: 'Nauka', sculpture: 'Rzeźba'};
const UNKNOWN = ['cena nieznana', 'cena wkrótce'];
const FIELDS = {
  exhibition: [['title', 'Tytuł', 'full'], ['subtitle', 'Podtytuł', 'full'], ['start_date', 'Od', '', 'date'], ['end_date', 'Do', '', 'end'], ['topic', 'Temat', '', 'topic'], ['price', 'Cena', 'full', 'price'],
    ['description', 'Opis', 'full', 'area'], ['source_url', 'Strona wystawy', 'full'], ['ticket_url', 'Kasa tej wystawy (puste = kasa muzeum)', 'full', 'maybe']],
  venue: [['name', 'Nazwa', 'full'], ['address', 'Adres'], ['hours', 'Godziny'], ['prices', 'Ceny', 'full'], ['free_day', 'Darmowy dzień', '', 'maybe'], ['description', 'Opis', 'full', 'area'], ['website', 'Strona', 'full'], ['ticket_url', 'Kasa online', 'full', 'maybe']],
};
export const LABELS = Object.fromEntries(Object.values(FIELDS).flat().map(f => [f[0], f[1]]));
export const show = (f, v) => v == null ? {end_date: 'bez daty końca', price: 'wstęp wolny'}[f] || 'puste' : f === 'topic' ? TOPICS[v] : f.endsWith('_date') ? day(v) : v === '' ? 'puste' : v;

/** Uwaga pod polem: co jest na stronie źródłowej i jak do tego wrócić. */
export function sourceNote(it, fields, label, onDone) {
  const ed = store.editsOf(it), mine = fields.filter(f => ed[f]), draft = store.drafts[it.kind + ':' + it.id] || {};
  if (!mine.length || fields.some(f => f in draft)) return null;
  const moved = mine.some(f => ed[f].source_changed_at);
  const n = h`<div class="note ${moved ? 'now' : ''}"><span>${moved ? 'Na stronie jest teraz: ' : 'Poprawione. Na stronie: '}${label ?? show(fields[0], ed[fields[0]].base)}</span><button type="button" class="link">Weź ze źródła</button></div>`;
  const pick = values => { store.setFields(it, values); onDone(); };
  n.querySelector('button').onclick = () => pick(Object.fromEntries(mine.map(f => [f, ed[f].base])));
  if (moved) { const b = h`<button type="button" class="link">Zostaw moje</button>`; b.onclick = () => pick(Object.fromEntries(mine.map(f => [f, ed[f].value]))); n.append(b); }
  return n;
}
/** @param onChange po każdej zmianie, @param redraw gdy zmienia się układ formularza */
export function form(it, onChange, redraw) {
  const f = h`<form class="form"></form>`; f.onsubmit = e => e.preventDefault();
  const waiting = store.pendingOf(it).filter(c => c.action === 'fields');
  for (const [k, name, cls = '', type] of FIELDS[it.kind]) {
    const v = store.now(it)[k], id = 'f-' + k, box = h`<div class="field ${cls}"><label for="${id}">${name}</label></div>`;
    const put = value => { store.setFields(it, {[k]: value}); mark(); onChange(k); };
    const input = (kind, value) => h`<input id="${id}" type="${kind}" value="${value ?? ''}">`;
    let i;
    if (type === 'area') { i = h`<textarea id="${id}"></textarea>`; i.value = v || ''; }
    else if (type === 'topic') { i = h`<select id="${id}">${Object.entries(TOPICS).map(([a, b]) => option(a, b))}</select>`; i.value = v; }
    else if (type === 'date' || type === 'end') i = input('date', v);
    else i = input('text', v);
    i.oninput = () => put(type === 'maybe' ? i.value.trim() || null : i.value);
    if (type === 'price') {
      // Pusta cena w bazie znaczy „za darmo”, więc wybór jest osobno.
      const mode = v === null ? 'free' : UNKNOWN.includes(v) ? v : 'paid', two = h`<div class="two"><select aria-label="Rodzaj ceny"><option value="free">Wstęp wolny</option><option value="paid">Płatna</option>${UNKNOWN.map(u => option(u, u[0].toUpperCase() + u.slice(1)))}</select></div>`, s = two.firstChild;
      s.value = mode; i.hidden = mode !== 'paid'; two.append(i); box.append(two); i.placeholder = 'np. normalny 30 zł, ulgowy 20 zł';
      s.onchange = () => { i.hidden = s.value !== 'paid'; if (s.value === 'paid') { i.value = it.row.price && !UNKNOWN.includes(it.row.price) ? it.row.price : ''; put(i.value); i.focus(); } else put(s.value === 'free' ? null : s.value); };
    } else box.append(i);
    if (type === 'end') {
      if (it.row.permanent) { i.replaceWith(h`<p class="small">Wystawa stała</p>`); }
      else {
        const c = h`<label class="check"><input type="checkbox"> Bez daty końca</label>`, b = c.firstChild; b.checked = v === null; i.disabled = b.checked; box.append(c);
        b.onchange = () => { i.disabled = b.checked; if (b.checked) i.value = ''; put(b.checked ? null : i.value); };
      }
    }
    const note = sourceNote(it, [k], null, redraw); if (note) box.append(note);
    for (const c of waiting) if (k in c.payload) box.append(h`<div class="note"><span>Czeka na zgodę: ${show(k, c.payload[k])} (${c.author_email})</span></div>`);
    const mark = () => i.classList.toggle('edited', !same(store.now(it)[k], it.row[k])); mark();
    f.append(box);
  }
  const src = web(it.row.source_url || it.row.website);
  if (src) f.append(h`<p class="full small"><a href="${src}" target="_blank" rel="noreferrer">Otwórz stronę źródłową</a> i porównaj dane.</p>`);
  return f;
}
