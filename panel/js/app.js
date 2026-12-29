// Główne okno: logowanie, lista, zakładki, pasek zapisu.
import {h, part, $} from './dom.js';
import * as api from './api.js';
import * as store from './store.js';
import {makeChecker, loadInBrowser, headInBrowser} from './check.js';
import {keyOf, photoProblem, plural, day, PHOTO_FIELDS} from './model.js';
import {form, sourceNote} from './form.js';
import {gallery, addPhoto} from './photos.js';
import {boards} from './frames.js';
import {filmView} from './films.js';
import {approvals, historyView, peopleView, changedSince} from './team.js';

const FILM_TABS = [['new', 'Do obejrzenia'], ['none', 'Bez filmu'], ['has', 'W aplikacji']];
const S = {film: 'new', kind: 'new', view: null, tab: 'txt', city: '', q: '', todo: false, key: null, sel: 0, change: false, busy: false, error: ''};
const checker = makeChecker({load: loadInBrowser, head: headInBrowser, store: localStorage, onChange: later(() => { if ($('#list')) list(); }, 400)});
function later(f, ms) { let t = 0; return () => { t ||= setTimeout(() => { t = 0; f(); }, ms); }; }

// ── Start i logowanie ──
async function start() {
  if (window.top !== window) return; // panel w cudzej ramce: nic nie pokazujemy
  let back = null;
  try { await api.connect(); } catch { return fatal('Panel się nie wczytał. Odśwież stronę.'); }
  try { back = await api.finishLogin(); } catch (e) { return loginScreen(e.message); }
  if (back?.popup) { window.close(); return fatal('Zalogowano. Zamknij to okno i wróć do panelu.'); }
  if (api.who()) await open(); else loginScreen();
}
function fatal(message, again) { const n = h`<div class="login"><p>${message}</p></div>`; if (again) { const b = h`<button class="go">Spróbuj ponownie</button>`; b.onclick = again; n.append(b); } document.body.replaceChildren(n); }
function loginScreen(message = '') {
  const n = h`<div class="login"><div class="in"><div class="brand">gaze</div><p class="error" role="alert">${message}</p><button class="go">Zaloguj przez Google</button></div></div>`;
  n.querySelector('.go').onclick = async e => { e.target.disabled = true; location.href = await api.loginUrl(false); };
  document.body.replaceChildren(n);
}
async function open() {
  document.body.replaceChildren(h`<p class="load">Wczytuję…</p>`);
  try {
    if (!await store.loadMe()) { const {email} = api.who(); await api.logout(); return loginScreen(`Konto ${email} nie ma dostępu do panelu. Poproś właściciela o dodanie tego adresu.`); }
    await store.load();
  } catch (e) { return api.who() ? fatal(e.message, open) : loginScreen(e.message); }
  S.city = store.cityNames()[0] || '';
  S.kind = store.isOwner() && store.pending().length ? 'ask' : live().some(store.isNew) ? 'new' : 'exhibition';
  shell(); first();
  checker.add(live().map(it => store.photos(it)[0]?.url));
}

// ── Listy ──
const live = () => [...store.items.values()];
const cur = () => S.view ? null : S.kind === 'ask' ? asked().find(it => keyOf(it) === S.key) : store.items.get(S.key);
/** Pozycje z propozycjami moderatorów, najstarsze pierwsze. */
const asked = () => [...new Map(store.pending().reverse().map(c => { const it = store.targetOf(c); return [keyOf(it), it]; })).values()];
const waits = it => store.pendingOf(it).length > 0;
const lack = it => photoProblem(it.row, checker.status);
/** Poprawione (jeszcze niezapisane) zostają na liście z dopiskiem, ale już się nie liczą. */
const solved = it => store.noPhoto.has(keyOf(it)) || !photoProblem(store.now(it), checker.status);
const lacking = () => live().filter(it => !store.isNew(it) && lack(it));
const hasFrame = it => { const p = store.photos(it)[0]; return !!(p && store.frameOf(p.url)); };
const filmPool = tab => live().filter(it => it.kind === 'exhibition' && (tab === 'new' ? store.toWatch(it).length : tab === 'has' ? it.row.film : !it.row.film && !store.toWatch(it).length))
  .sort((a, b) => !!a.row.permanent - !!b.row.permanent || (store.cityOf(b).localeCompare(store.cityOf(a), 'pl') || store.venueOf(a).name.localeCompare(store.venueOf(b).name, 'pl')));
function pool() {
  if (S.kind === 'ask') return asked();
  if (S.kind === 'film') return filmPool(S.film);
  if (S.kind === 'photo') return lacking().sort((a, b) => (lack(b) === 'dead') - (lack(a) === 'dead'));
  if (S.kind === 'new') return live().filter(store.isNew);
  return live().filter(it => it.kind === S.kind && !store.isNew(it) && store.cityOf(it) === S.city)
    .sort((a, b) => !!a.row.permanent - !!b.row.permanent || (a.kind === 'exhibition' ? store.venueOf(a).name.localeCompare(store.venueOf(b).name, 'pl') : 0));
}
function shell() {
  const n = h`<div></div>`;
  n.innerHTML = part`<aside><div class="head"><div class="brand">gaze</div>
    <nav id="kind"><button data-k="ask" id="ask" class="pink">Do zgody<b></b></button><button data-k="new">Nowe<b id="newN"></b></button><button data-k="exhibition">Wystawy</button><button data-k="venue">Muzea</button><button data-k="film">Filmy<b id="filmN"></b></button><button data-k="photo" id="alarm" class="orange">Bez zdjęcia<b></b></button></nav>
    <div class="seg" id="films">${FILM_TABS.map(([k, l]) => part`<button data-f="${k}">${l}</button>`)}</div>
    <input type="search" id="q" aria-label="Szukaj" placeholder="Szukaj">
    <div class="seg" id="city">${store.cityNames().map(c => part`<button data-c="${c}">${c}</button>`)}</div>
    <label class="check" id="todoRow"><input type="checkbox" id="todo"> Tylko bez ustawionego kadru</label></div>
    <div id="list"></div><div class="foot small"><button class="link" id="log">Historia</button>${store.isOwner() ? part`<button class="link" id="people">Ludzie</button>` : ''}<button class="link" id="out" title="${store.me.email}">Wyloguj</button></div></aside>
    <main id="main"></main><div class="bar" id="bar" hidden><span id="barText" role="status"></span><div><button id="undo"></button><button class="main" id="save"></button></div></div>`.s;
  document.body.replaceChildren(...n.childNodes);
  document.querySelectorAll('#kind button').forEach(b => { b.onclick = () => { S.kind = b.dataset.k; first(); }; });
  document.querySelectorAll('#city button').forEach(b => { b.onclick = () => { S.city = b.dataset.c; first(); }; });
  document.querySelectorAll('#films button').forEach(b => { b.onclick = () => { S.film = b.dataset.f; first(); }; });
  $('#log').onclick = () => { S.view = 'log'; list(); draw(); act(async () => { await store.loadChanges(); draw(); }); };
  if ($('#people')) $('#people').onclick = () => { S.view = 'people'; list(); draw(); };
  $('#q').value = S.q; $('#q').oninput = e => { S.q = e.target.value; list(); };
  $('#todo').onchange = e => { S.todo = e.target.checked; list(); };
  $('#out').onclick = async () => { if (store.changed().length && !confirm('Niezapisane zmiany przepadną. Wylogować?')) return; store.discardAll(); await api.logout(); loginScreen(); };
  $('#undo').onclick = undo; $('#save').onclick = save;
}
function list() {
  document.querySelectorAll('#kind button').forEach(b => b.setAttribute('aria-pressed', !S.view && b.dataset.k === S.kind));
  document.querySelectorAll('#city button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === S.city));
  document.querySelectorAll('#films button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === S.film)); $('#films').hidden = S.kind !== 'film' || !!S.view;
  $('#newN').textContent = live().filter(store.isNew).length || ''; $('#filmN').textContent = filmPool('new').length || '';
  const n = lacking().filter(it => !solved(it)).length, across = S.kind === 'new' || S.kind === 'photo' || S.kind === 'ask' || S.kind === 'film', asks = asked().length;
  $('#ask').hidden = !store.isOwner() || (!asks && S.kind !== 'ask'); $('#ask b').textContent = asks;
  $('#alarm').hidden = !lacking().length && S.kind !== 'photo'; $('#alarm b').textContent = n;
  $('#city').hidden = across; $('#todoRow').hidden = across;
  const q = S.q.trim().toLowerCase();
  const items = pool().filter(it => (store.name(it) + ' ' + (store.venueOf(it)?.name || '')).toLowerCase().includes(q) && (across || !S.todo || !hasFrame(it)));
  const box = $('#list'), at = box.scrollTop, out = []; let sec;
  if (S.kind === 'photo') {
    const left = checker.left(), unknown = live().filter(it => checker.status(store.photos(it)[0]?.url) === 'unknown').length;
    if (left) out.push(h`<p class="small" style="padding:6px">Sprawdzam zdjęcia, zostało ${left}</p>`);
    else if (unknown) out.push(h`<p class="small" style="padding:6px">Nie udało się sprawdzić: ${unknown}. Panel spróbuje przy następnym otwarciu.</p>`);
  }
  if (!items.length) out.push(h`<p class="small" style="padding:12px">${q || S.todo ? 'Nic nie pasuje. Zmień wyszukiwanie albo filtr.' : S.kind === 'ask' ? 'Nic nie czeka na zgodę.' : S.kind === 'new' || (S.kind === 'film' && S.film === 'new') ? 'Wszystko przejrzane.' : 'Nic tu nie ma.'}</p>`);
  for (const it of items) {
    const k = keyOf(it), p = store.photos(it)[0], none = !p || photoProblem(store.now(it), checker.status);
    if (S.kind === 'photo') { const s = lack(it) === 'dead' ? 'Zdjęcie przestało działać' : 'Nigdy nie było zdjęcia'; if (s !== sec) out.push(h`<p class="sec">${sec = s}</p>`); }
    const sub = across ? store.cityOf(it) + ' · ' + (it.kind === 'venue' ? 'muzeum' : store.venueOf(it)?.name || '') : it.kind === 'venue' ? 'Zdjęcia: ' + store.photos(it).length : store.venueOf(it)?.name;
    const mark = S.kind === 'photo' && store.noPhoto.has(k) ? 'pominięte' : S.kind === 'photo' && solved(it) ? 'dodane' : store.isChanged(it) ? 'zmiana' : S.kind === 'ask' ? store.pendingOf(it).length : waits(it) ? 'czeka' : store.editsOf(it) && Object.values(store.editsOf(it)).some(e => e.source_changed_at) ? 'źródło!' : S.kind === 'new' && none ? 'bez zdjęcia' : hasFrame(it) ? 'kadr' : '';
    const b = h`<button class="item" aria-current="${!S.view && k === S.key}">${none ? part`<i class="none"></i>` : part`<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${p.url}">`}<span><b>${store.name(it)}</b><span class="small">${sub}</span></span><span class="mark">${mark}</span></button>`;
    b.onclick = () => { S.view = null; S.key = k; S.sel = 0; S.change = false; S.error = ''; list(); draw(); $('#main').scrollTop = 0; };
    out.push(b);
  }
  box.replaceChildren(...out); box.scrollTop = at; bar(); return items;
}
function first() {
  S.view = null; if (S.kind === 'film' && S.film === 'new' && !filmPool('new').length) S.film = 'none';
  if (S.kind === 'photo') S.tab = 'img'; $('#list').scrollTop = 0; S.key = null; S.sel = 0; S.change = false; S.error = '';
  const l = list(); S.key = l[0] ? keyOf(l[0]) : null; list(); draw(); $('#main').scrollTop = 0;
}

// ── Pozycja ──
function draw() {
  const m = $('#main'), it = cur(); m.replaceChildren(); bar();
  if (S.view === 'log') { m.append(historyView({open: show, undo: undoChange, withdraw: c => act(async () => { await store.withdraw(c); draw(); })})); return; }
  if (S.view === 'people') { drawPeople(m); return; }
  if (!it) { m.append(h`<p class="small">${S.kind === 'ask' ? 'Nic nie czeka na zgodę.' : S.kind === 'film' ? 'Nic do obejrzenia. Wystawy, dla których warto poszukać filmu, są w „Bez filmu”.' : S.kind === 'new' ? 'Nic do przejrzenia. Nowe wystawy pojawią się tu po następnym pobraniu.' : 'Wybierz pozycję z listy.'}</p>`); return; }
  const ps = store.photos(it); S.sel = Math.min(S.sel, Math.max(0, ps.length - 1));
  const p = ps[S.sel], r = store.now(it), bits = [it.kind === 'venue' ? it.row.district : store.venueOf(it)?.name, it.kind === 'exhibition' && (r.permanent ? 'wystawa stała' : r.end_date ? 'do ' + day(r.end_date) : 'bez daty końca'), p?.credit].filter(Boolean);
  const top = h`<div class="top"><div><h1>${store.name(it)}</h1><p class="small" style="margin-top:6px">${bits.join(' · ')}</p></div><div class="seg tabs"><button data-t="txt">Treść</button><button data-t="img">Zdjęcia</button></div></div>`;
  if (S.kind === 'ask') { top.lastChild.remove(); m.append(top, approvals(it, decide)); return; }
  if (S.kind === 'film') { top.lastChild.remove(); $('p', top).remove(); m.append(top, filmView(it, S.film, list => film(it, list))); return; }
  top.querySelectorAll('.tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.t === S.tab); b.onclick = () => { S.tab = b.dataset.t; draw(); }; });
  m.append(top);
  if (S.tab === 'txt') { m.append(form(it, k => { if (k === 'title' || k === 'name') $('h1').textContent = store.name(it); refreshList(); }, () => { list(); draw(); })); if (it.kind === 'exhibition') { const f = it.row.film, b = h`<p class="small" style="margin-top:16px">Film: ${f ? f.author || 'jest' : 'brak'} <button class="link">Pokaż w „Filmy”</button></p>`; b.lastChild.onclick = () => { S.film = store.toWatch(it).length ? 'new' : f ? 'has' : 'none'; S.kind = 'film'; S.key = keyOf(it); S.q = $('#q').value = ''; list_(); }; m.append(b); } return; }
  const note = sourceNote(it, PHOTO_FIELDS, 'inne zdjęcia', () => { list(); draw(); }); if (note) { note.style.marginBottom = '16px'; m.append(note); }
  for (const c of store.pendingOf(it)) if (c.action !== 'fields' || PHOTO_FIELDS.some(f => f in c.payload)) { m.append(h`<p class="note" style="margin-bottom:16px">Czeka na zgodę: ${{fields: 'zdjęcia', frame: 'kadr', review: 'decyzja o wystawie', no_photo: 'bez zdjęcia'}[c.action]} (${c.author_email})</p>`); }
  const why = photoProblem(r, checker.status), added = url => { S.change = false; S.sel = 0; checker.set(url, 'ok'); list(); draw(); };
  if (why) m.append(addPhoto(it, why, added, on => act(async () => { if (await store.setNoPhoto(it, on) === 'pending') toast(SENT); list(); draw(); })));
  if (why && it.kind === 'exhibition') return;
  if (it.kind === 'venue' && ps.length) m.append(gallery(it, S.sel, (i, moved) => { S.sel = i; if (moved) list(); draw(); }));
  if (why) return;
  if (S.sel) { m.append(h`<section class="view" style="max-width:520px"><img alt="" referrerpolicy="no-referrer" src="${p.url}" style="width:100%;border-radius:12px;display:block"><p>To zdjęcie widać w aplikacji w całości, po otwarciu galerii. Kadr ustawia się tylko dla głównego.</p></section>`); return; }
  m.append(boards(it, p.url, bar, list));
  const more = h`<div style="margin-top:34px"></div>`, b = h`<button class="link">${it.kind === 'venue' ? 'Dodaj zdjęcie z adresu' : 'Zmień zdjęcie'}</button>`;
  b.onclick = () => { S.change = true; more.replaceChildren(addPhoto(it, 'change', added, null)); more.scrollIntoView({block: 'nearest'}); };
  more.append(b); m.append(more);
}
const SENT = 'Wysłane do zgody właściciela.';
const refreshList = later(() => { if ($('#list')) list(); }, 300);

// ── Zapis ──
function bar() {
  if (!$('#bar')) return;
  const own = store.isOwner(), it = cur(), fresh = it && S.kind !== 'ask' && S.kind !== 'film' && store.isNew(it), n = store.changed().filter(x => !store.isNew(x)).length, t = $('#barText');
  $('#bar').hidden = !fresh && !n && !S.error;
  $('#undo').textContent = fresh ? (own ? 'Odrzuć' : 'Zaproponuj odrzucenie') : 'Cofnij zmiany'; $('#save').textContent = S.busy ? 'Zapisuję…' : fresh ? (own ? 'Wpuść do aplikacji' : 'Zaproponuj wpuszczenie') : S.error ? 'Spróbuj ponownie' : own ? 'Opublikuj' : 'Wyślij do zgody';
  $('#undo').disabled = $('#save').disabled = S.busy; t.classList.toggle('error', !!S.error);
  t.textContent = S.error || (fresh ? (waits(it) ? 'Czeka na zgodę właściciela' : 'Nie ma jej jeszcze w aplikacji') : `${n} ${plural(n, 'pozycja ma', 'pozycje mają', 'pozycji ma')} ${own ? 'nieopublikowane' : 'niewysłane'} zmiany`);
}
async function act(f) {
  if (S.busy) return false;
  S.busy = true; S.error = ''; bar();
  try { await f(); return true; }
  catch (e) { S.error = e.message; if (!api.who()) toast('Sesja wygasła. Zmiany zostają na ekranie.', 'Zaloguj ponownie', relogin); return false; }
  finally { S.busy = false; if ($('#list')) list(); }
}
/** Logowanie w osobnym oknie: panel zostaje otwarty, więc niezapisane zmiany nie giną. */
async function relogin() {
  const w = window.open('about:blank', 'gaze-login', 'width=520,height=680');
  if (!w) return toast('Przeglądarka zablokowała okno logowania. Zezwól na nie i spróbuj ponownie.', 'Zaloguj ponownie', relogin);
  w.location.href = await api.loginUrl(true);
}
addEventListener('storage', async e => {
  if (e.key !== api.STORE || !e.newValue || api.who() || !$('#bar')) return;
  api.reload(); const before = store.me?.email;
  // Inne konto = inne uprawnienia: wczytujemy panel od nowa.
  try { if ((await store.loadMe())?.email !== before) return void location.reload(); } catch { /* zapis i tak powie, co nie działa */ }
  $('.toast')?.remove(); S.error = ''; bar();
});
// Po powrocie do karty: czy ktoś czegoś nie zaproponował.
let looked = Date.now();
addEventListener('focus', () => { if (Date.now() - looked < 60000 || !api.who() || !$('#list') || S.busy) return; looked = Date.now(); store.loadChanges().then(() => { if ($('#list')) list(); }, () => {}); });

function show(it) { S.view = null; S.kind = store.isNew(it) ? 'new' : it.kind; S.city = store.cityOf(it) || S.city; S.q = ''; $('#q').value = ''; S.key = keyOf(it); S.sel = 0; S.tab = 'txt'; S.change = false; list(); draw(); $('.item[aria-current=true]')?.scrollIntoView({block: 'nearest'}); }
/** Zgoda albo odrzucenie, po kolei; błąd zatrzymuje resztę. */
async function decide(changes, ok) {
  let done = 0; const it = cur();
  await act(async () => { try { for (const c of changes) { await store.decide(c, ok); done++; } } finally { if (done) await store.load(); } });
  if (done) { toast(ok ? `Przyjęte: ${done}. Aplikacja pokaże to po następnym pobraniu danych.` : 'Odrzucone. Nic się nie zmieniło.'); if (store.pendingOf(it).length) { list(); draw(); } else step(); }
}
/** Decyzja o filmie i od razu następna pozycja. */
async function film(it, list) {
  const l = pool(), i = l.indexOf(it); let r;
  await act(async () => { for (const p of list) r = await store.decideFilm(it, p); await store.loadChanges(); });
  if (!r) return;
  const p = list.at(-1); toast(r === 'pending' ? SENT : p.status === 'accepted' ? `Film jest w aplikacji: „${store.name(it)}”` : 'Film odrzucony', r === 'accepted' && S.film === 'new' ? 'Cofnij' : null, () => { const c = store.changes.find(x => x.action === 'film' && x.item_id === it.id && x.status === 'accepted'); if (c) act(async () => { await store.undoChange(c); await store.load(); S.kind = 'film'; S.film = 'new'; S.view = null; S.key = keyOf(it); list_(); }); });
  if (S.kind !== 'film' || cur() !== it) return list_();
  const now = pool(); if (!now.includes(it)) { const next = l.slice(i + 1).find(x => now.includes(x)) || now[0]; S.key = next ? keyOf(next) : null; }
  list_(); $('#main').scrollTop = 0;
}
const list_ = () => { list(); draw(); $('.item[aria-current=true]')?.scrollIntoView({block: 'nearest'}); };
addEventListener('keydown', e => { if (S.kind !== 'film' || S.view || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,textarea,select,dialog')) return; const b = $(`#main [data-key="${CSS.escape(e.key.toLowerCase())}"]`); if (b && !S.busy) { e.preventDefault(); b.click(); } });
async function undoChange(c) {
  if (changedSince(c) && !confirm('To samo zmieniono później jeszcze raz. Cofnięcie wróci do stanu sprzed tej starszej zmiany. Cofnąć?')) return;
  if (await act(async () => { await store.undoChange(c); await store.load(); })) { toast('Cofnięte'); list(); draw(); }
}
async function drawPeople(m) {
  m.append(h`<p class="small">Wczytuję…</p>`);
  try { const l = await store.people(); if (S.view !== 'people') return; m.replaceChildren(peopleView(l, async f => { const ok = await act(f); if (ok && S.view === 'people') draw(); return ok; })); }
  catch (e) { if (S.view === 'people') m.replaceChildren(h`<p class="error">${e.message}</p>`); }
}
async function save() {
  const it = cur(), fresh = it && store.isNew(it);
  if (fresh) { let r; if (await act(async () => { r = await store.review(it, 'approved'); })) { toast(r === 'pending' ? SENT : `„${store.name(it)}” jest w aplikacji`); step(it); } return; }
  const todo = store.changed().filter(x => !store.isNew(x)); let done = 0, sent = false;
  // Po kolei; błąd jednej nie zatrzymuje reszty, a jej zmiany zostają.
  const ok = await act(async () => { const bad = []; for (const x of todo) try { sent = await store.publish(x) === 'pending' || sent; done++; } catch (e) { bad.push(e.message); if (!api.who() || e.code === 0) break; } if (bad.length) throw new Error(bad.join(' ')); });
  if (done) toast(sent ? SENT : `Zapisane: ${done}. Aplikacja pokaże to po następnym pobraniu danych.`);
  if (ok || done) draw();
}
async function undo() {
  const it = cur();
  if (it && store.isNew(it)) {
    if (store.isChanged(it) && !confirm('Odrzucić wystawę razem z niezapisanymi zmianami?')) return;
    let r;
    if (await act(async () => { r = await store.review(it, 'rejected'); })) { store.discard(it); if (r === 'pending') toast(SENT); else toast(`Odrzucona: „${it.row.title}”`, 'Przywróć', () => act(async () => { await store.review(it, 'new'); S.kind = 'new'; S.key = keyOf(it); list(); draw(); })); step(it); }
    return;
  }
  const c = store.changed().filter(x => !store.isNew(x));
  if (c.length > 1 && !confirm(`Cofnąć niezapisane zmiany w ${c.length} pozycjach?`)) return;
  c.forEach(store.discard); S.error = ''; S.sel = 0; list(); draw();
}
/** Po decyzji: następna z kolejki. */
function step(from) {
  // Moderatorowi pozycja zostaje na liście („czeka”), więc idziemy do następnej, która nie czeka.
  S.key = null; const l = list(), i = l.findIndex(x => x === from), next = S.kind === 'new' ? [...l.slice(i + 1), ...l].find(x => !waits(x)) || l[0] : l[0]; S.key = next ? keyOf(next) : null; S.sel = 0; list(); draw(); $('#main').scrollTop = 0;
}
let toastTimer = 0;
function toast(message, label, f) {
  $('.toast')?.remove(); clearTimeout(toastTimer); const n = h`<div class="toast" role="status"><span>${message}</span></div>`;
  if (label) { const b = h`<button>${label}</button>`; b.onclick = () => { n.remove(); f(); }; n.append(b); }
  document.body.append(n); toastTimer = setTimeout(() => n.remove(), label ? 12000 : 5000);
}
addEventListener('beforeunload', e => { if (store.changed().length) e.preventDefault(); });
start();
