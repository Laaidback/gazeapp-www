// „Do zgody”, historia i ludzie.
import {h, part} from './dom.js';
import {photosOf, PHOTO_FIELDS, keyOf, same, titleOf} from './model.js';
import {LABELS, show} from './form.js';
import {miniature} from './frames.js';
import {player} from './films.js';
import {platform} from './film.js';
import * as store from './store.js';

const REVIEW = {new: 'czeka na przejrzenie', approved: 'w aplikacji', rejected: 'odrzucona'}, STATUS = {pending: 'czeka na zgodę', accepted: 'przyjęte', rejected: 'odrzucone', withdrawn: 'wycofane'};
const when = t => new Date(t).toLocaleString('pl-PL', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
const what = c => c.action === 'fields' ? [...new Set(Object.keys(c.payload).map(f => PHOTO_FIELDS.includes(f) ? 'Zdjęcia' : LABELS[f] || f))].join(', ') : {frame: 'Kadr', review: {approved: 'Wpuszczenie do aplikacji', rejected: 'Odrzucenie', new: 'Powrót do „Nowe”'}[c.payload], film: {accepted: 'Film w aplikacji', rejected: 'Odrzucenie filmu', new: 'Film z powrotem do obejrzenia'}[c.payload.status], no_photo: c.payload ? 'Zostaw bez zdjęcia' : 'Przywrócenie na listę bez zdjęcia'}[c.action];

/** Wiersze „teraz → propozycja”. `then` = wartości do pokazania po lewej. */
function diff(c, it, then) {
  const n = h`<div class="diff"></div>`, row = (label, a, b) => { const r = h`<div class="drow"><b>${label}</b><div><span class="small">${then.label}</span></div><div><span class="small">${then.other}</span></div></div>`; r.children[1].append(a); r.children[2].append(b); n.append(r); };
  const text = v => h`<p>${v}</p>`, strip = ps => { const s = h`<div class="strip"></div>`; ps.forEach(p => s.append(h`<img alt="" title="${p.credit || ''}" referrerpolicy="no-referrer" src="${p.url}">`)); if (!ps.length) s.append(text('bez zdjęcia')); return s; };
  if (c.action === 'fields') {
    for (const f of Object.keys(c.payload)) if (!PHOTO_FIELDS.includes(f)) row(LABELS[f] || f, text(show(f, then.fields[f])), text(show(f, c.payload[f])));
    if (PHOTO_FIELDS.some(f => f in c.payload)) { const a = photosOf(then.fields), b = photosOf(c.payload); row('Zdjęcia', strip(a), strip(b)); if (a[0] && b[0]?.url === a[0].url && b[0].credit !== a[0].credit) row('Podpis', text(a[0].credit), text(b[0].credit)); }
  } else if (c.action === 'frame') row('Kadr', miniature(it.kind, c.item_id, then.frame), miniature(it.kind, c.item_id, c.payload));
  else if (c.action === 'film') { const f = x => x ? h`<p><a href="${x.url}" target="_blank" rel="noreferrer">${x.author || platform(x.url)}</a></p>` : text('bez filmu'); row('Film', f(then.film), f(c.payload.film)); if (then.live) n.append(player(c.payload.url, c.payload.film?.vertical)); }
  else row(what(c), text(c.action === 'review' ? REVIEW[then.review] : then.noPhoto ? 'pominięte' : 'na liście'), text(c.action === 'review' ? REVIEW[c.payload] : c.payload ? 'pominięte' : 'na liście'));
  return n;
}
const now = (c, it) => ({label: 'Teraz', other: 'Propozycja', live: true, film: it.row.film, fields: it.row, frame: store.frames[c.item_id] || null, review: it.row.review, noPhoto: store.noPhoto.has(keyOf(it))});
const past = c => ({label: 'Przed', other: 'Po', film: c.before?.film, fields: c.before, frame: c.before, review: c.before, noPhoto: c.before});

/** Propozycje dla jednej pozycji. `run(f)` wykonuje zapis z obsługą błędu. */
export function approvals(it, run) {
  const list = store.inOrder(store.pendingOf(it)), n = h`<div class="cards"></div>`;
  for (const c of list) {
    const card = h`<section class="ask"><header><h2>${what(c)}</h2><span class="small">${c.author_email} · ${when(c.created_at)}</span></header></section>`; card.append(diff(c, it, now(c, it)));
    const acts = h`<div class="acts"><button class="go">Zgoda</button><button class="link">Odrzuć</button></div>`; acts.children[0].onclick = () => run([c], true); acts.children[1].onclick = () => run([c], false); card.append(acts); n.append(card);
  }
  if (list.length > 1) { const b = h`<div class="acts" style="margin-bottom:16px"><button class="go">Zgoda na wszystkie (${list.length})</button></div>`; b.firstChild.onclick = () => run(list, true); n.prepend(b); }
  return n;
}

export function historyView({open, undo, withdraw}) {
  const n = h`<div><h1>Historia</h1><p class="small" style="margin:6px 0 18px">Ostatnie zmiany z panelu. Cotygodniowe odświeżanie danych nie jest tu zapisywane.</p></div>`;
  if (!store.changes.length) n.append(h`<p>Nikt jeszcze nic nie zmienił.</p>`);
  for (const c of store.changes) {
    const it = store.targetOf(c), d = h`<details class="log"><summary><span class="small">${when(c.created_at)}</span><b>${titleOf(it)}</b><span>${what(c)}</span><span class="small">${c.author_email}</span><span class="st ${c.status}">${STATUS[c.status]}</span></summary></details>`;
    d.addEventListener('toggle', () => {
      if (!d.open || d.children.length > 1) return;
      const body = h`<div class="inside"></div>`, acts = h`<div class="acts"></div>`; body.append(diff(c, it, past(c)));
      if (c.decided_by && c.decided_by !== c.author_email) body.append(h`<p class="small">Decyzja: ${c.decided_by}, ${when(c.decided_at)}</p>`);
      const add = (label, f) => { const b = h`<button class="link">${label}</button>`; b.onclick = f; acts.append(b); };
      if (!it.gone) add('Otwórz', () => open(it));
      if (c.status === 'pending' && c.author_email === store.me.email) add('Wycofaj', () => withdraw(c));
      if (c.status === 'accepted' && store.isOwner() && !same(c.before, c.payload)) add('Cofnij tę zmianę', () => undo(c));
      body.append(acts); d.append(body);
    });
    n.append(d);
  }
  return n;
}
/** Czy po tej zmianie ktoś zmienił to samo jeszcze raz. */
export const changedSince = c => store.changes.some(x => x.id > c.id && x.status === 'accepted' && x.action === c.action && x.kind === c.kind && x.item_id === c.item_id && (c.action !== 'fields' || Object.keys(c.payload).some(f => f in x.payload)));

export function peopleView(list, run) {
  const n = h`<div style="max-width:640px"><h1>Ludzie</h1><p class="small" style="margin:6px 0 18px">Moderator proponuje zmiany, a do aplikacji trafiają po zgodzie właściciela. Każdy loguje się swoim kontem Google.</p></div>`;
  for (const p of list) {
    const mine = p.email === store.me.email, r = h`<div class="person"><div><b>${p.email}</b>${mine ? part` <span class="small">to Ty</span>` : ''}</div><select aria-label="Rola: ${p.email}"><option value="moderator">Moderator</option><option value="owner">Właściciel</option></select><button class="link">Odbierz dostęp</button></div>`, s = r.children[1];
    s.value = p.role; s.disabled = mine; r.children[2].hidden = mine;
    s.onchange = async () => { if ((s.value === 'owner' && !confirm(`${p.email} będzie zatwierdzać zmiany i zarządzać ludźmi. Zmienić?`)) || !await run(() => store.setPerson(p.email, s.value))) s.value = p.role; };
    r.children[2].onclick = () => { if (confirm(`Odebrać dostęp: ${p.email}?`)) run(() => store.setPerson(p.email, null)); }; n.append(r);
  }
  const f = h`<form class="add"><label>Adres konta Google<input type="email" name="email" required placeholder="ktos@gmail.com"></label><button class="go">Dodaj moderatora</button></form>`;
  f.onsubmit = e => { e.preventDefault(); const m = f.email.value.trim().toLowerCase(); if (!list.some(p => p.email === m)) run(() => store.setPerson(m, 'moderator')); }; n.append(f); return n;
}
