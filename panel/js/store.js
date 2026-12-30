// Dane panelu i niezapisane zmiany.
import * as api from './api.js';
import {keyOf, merged, toSave, problem, photosOf, same, isCurrent, titleOf} from './model.js';

export const items = new Map(), edits = {}, frames = {}, noPhoto = new Set(), films = {};
export const drafts = {}, frameDrafts = {};
export let me = null, changes = [];
export async function loadMe() { me = await api.rpc('panel_me'); return me; }
export const isOwner = () => me?.role === 'owner';
let cities = {};
export const today = () => new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Warsaw'});
const COLS = {
  exhibition: 'id,venue_id,title,subtitle,start_date,end_date,topic,price,description,source_url,photo_url,photo_credit,photos,permanent,review,film,ticket_url',
  venue: 'id,city_id,name,district,address,hours,prices,free_day,description,website,photo_url,photo_credit,photos,ticket_url',
};
const TABLE = {exhibition: 'exhibitions', venue: 'venues'};
const EDITS = 'panel_edits?select=kind,item_id,field,value,base,source_changed_at';
const addEdits = rows => rows.forEach(e => { (edits[e.kind + ':' + e.item_id] ||= {})[e.field] = e; });

const CHANGES = 'panel_changes?select=id,action,kind,item_id,payload,before,author,author_email,created_at,status,decided_by,decided_at,note';
/** Wszystko, co czeka, i ostatnie 200 z historii. */
export async function loadChanges() {
  const [wait, last] = await Promise.all([api.all(CHANGES + '&status=eq.pending&order=id'), api.some(CHANGES + '&order=id.desc', 200)]);
  changes = [...new Map([...last, ...wait].map(c => [c.id, c])).values()].sort((a, b) => b.id - a.id);
}
export async function load() {
  const [c, v, e, ed, f, n, , fi] = await Promise.all([
    api.all('cities?select=id,name&order=id'), api.all(`venues?select=${COLS.venue}&order=name,id`),
    api.all(`exhibitions?select=${COLS.exhibition}&or=(end_date.is.null,end_date.gte.${today()})&order=start_date,id`),
    api.all(EDITS + '&order=kind,item_id,field'), api.all('photo_frames?select=url,framing&order=url'), api.all('panel_no_photo?select=kind,item_id&order=kind,item_id'), loadChanges(), api.all('panel_films?select=item_id,url,data,status&order=item_id,found_at,url'),
  ]);
  cities = Object.fromEntries(c.map(x => [x.id, x.name])); items.clear(); noPhoto.clear();
  for (const o of [edits, frames, films]) for (const k in o) delete o[k];
  for (const row of v) items.set('venue:' + row.id, {kind: 'venue', id: row.id, row});
  for (const row of e) if (row.review !== 'rejected') items.set('exhibition:' + row.id, {kind: 'exhibition', id: row.id, row});
  fi.forEach(x => (films[x.item_id] ||= []).push(x));
  addEdits(ed); f.forEach(x => { frames[x.url] = x.framing; }); n.forEach(x => noPhoto.add(x.kind + ':' + x.item_id));
}
export const venueOf = it => it.kind === 'venue' ? it.row : items.get('venue:' + it.row.venue_id)?.row;
export const cityOf = it => cities[venueOf(it)?.city_id] || '';
export const cityNames = () => [...new Set([...items.values()].map(cityOf))].filter(Boolean).sort((a, b) => b.localeCompare(a, 'pl'));
export const isNew = it => it.row.review === 'new';

export const now = it => merged(it, drafts[keyOf(it)]);
export const name = it => titleOf(it, drafts[keyOf(it)]);
export const photos = it => photosOf(now(it));
export const editsOf = it => edits[keyOf(it)] || {};
export function setFields(it, fields) {
  const k = keyOf(it), d = {...drafts[k], ...fields};
  // Powrót do zapisanej wartości = brak zmiany (chyba że to „zostaw moje”).
  if (Object.keys(toSave(it, d, editsOf(it))).length) drafts[k] = d; else delete drafts[k];
}
export const frameOf = url => url in frameDrafts ? frameDrafts[url] : frames[url] ?? null;
export function setFrame(url, f) { if (same(f, frames[url])) delete frameDrafts[url]; else frameDrafts[url] = f; }
const frameUrls = it => photosOf(now(it)).map(p => p.url).filter(u => u in frameDrafts);
export const isChanged = it => keyOf(it) in drafts || frameUrls(it).length > 0;
export const changed = () => [...items.values()].filter(isChanged);
export function discard(it) { delete drafts[keyOf(it)]; frameUrls(it).forEach(u => delete frameDrafts[u]); }
export const discardAll = () => { for (const o of [drafts, frameDrafts]) for (const k in o) delete o[k]; };

async function refetch(it) {
  const [rows, ed] = await Promise.all([api.all(`${TABLE[it.kind]}?select=${COLS[it.kind]}&id=eq.${encodeURIComponent(it.id)}&order=id`),
    api.all(`${EDITS}&kind=eq.${it.kind}&item_id=eq.${encodeURIComponent(it.id)}&order=field`)]);
  if (rows[0]) it.row = rows[0];
  delete edits[keyOf(it)]; addEdits(ed);
}
const submit = (p_action, p_kind, p_id, p_payload) => api.rpc('panel_submit', {p_action, p_kind, p_id, p_payload});
/** Zapis jednej pozycji: 'accepted' = działa, 'pending' = czeka na zgodę. Zmiany znikają z listy dopiero po udanym zapisie; dopisane w trakcie zostają. */
export async function publish(it) {
  const k = keyOf(it), bad = problem(it, drafts[k]); let waits = false;
  if (bad) throw new Error(`${name(it)}. ${bad}`);
  const fields = toSave(it, drafts[k], editsOf(it));
  if (Object.keys(fields).length) {
    if (await submit('fields', it.kind, it.id, fields) === 'accepted') it.row = {...it.row, ...fields}; else waits = true;
    for (const f in fields) if (drafts[k] && same(drafts[k][f], fields[f])) delete drafts[k][f];
  }
  if (drafts[k] && !Object.keys(drafts[k]).length) delete drafts[k];
  for (const url of frameUrls(it)) {
    const f = frameDrafts[url];
    if (await submit('frame', 'photo', url, f) === 'accepted') { if (f) frames[url] = f; else delete frames[url]; } else waits = true;
    if (same(frameDrafts[url], f)) delete frameDrafts[url];
  }
  // Zapis już się udał: nieudane odświeżenie to nie błąd zapisu.
  await Promise.all([refetch(it), loadChanges()]).catch(() => {});
  return waits ? 'pending' : 'accepted';
}
export async function review(it, value) {
  if (value === 'approved' && isChanged(it)) await publish(it);
  const r = await submit('review', it.kind, it.id, value);
  if (r === 'accepted') { it.row = {...it.row, review: value}; if (value === 'rejected') items.delete(keyOf(it)); else items.set(keyOf(it), it); }
  await loadChanges().catch(() => {}); return r;
}
export async function setNoPhoto(it, on) {
  const r = await submit('no_photo', it.kind, it.id, on);
  if (r === 'accepted') { if (on) noPhoto.add(keyOf(it)); else noPhoto.delete(keyOf(it)); }
  await loadChanges().catch(() => {}); return r;
}

// ── Filmy ──
/** Kandydaci do obejrzenia; adres, o którym ktoś już zdecydował i czeka na zgodę, wypada z kolejki. */
export const toWatch = it => (films[it.id] || []).filter(c => c.status === 'new' && !pending().some(p => p.action === 'film' && p.item_id === it.id && p.payload.url === c.url));
export async function decideFilm(it, p) {
  const r = await submit('film', 'exhibition', it.id, p);
  if (r === 'accepted') { it.row = {...it.row, film: p.film}; const l = films[it.id] ||= [], c = l.find(x => x.url === p.url); if (c) c.status = p.status; else l.push({item_id: it.id, url: p.url, data: {}, status: p.status}); }
  return r;
}

// ── Zgody i historia ──
export const pending = () => changes.filter(c => c.status === 'pending');
/** Pozycja, której dotyczy zmiana. Kadr szuka zdjęcia także w propozycjach; skończona albo odrzucona wystawa dostaje samą nazwę. */
export function targetOf(c) {
  if (c.action !== 'frame') return items.get(c.kind + ':' + c.item_id) || {kind: c.kind, id: c.item_id, gone: true, row: {title: c.item_id, name: c.item_id}};
  const has = row => photosOf(row).some(p => p.url === c.item_id), by = [...items.values()].find(it => has(it.row));
  if (by) return by;
  const p = pending().find(x => x.action === 'fields' && has(x.payload));
  return p ? targetOf(p) : {kind: 'photo', id: c.item_id, gone: true, row: {title: 'Zdjęcie spoza listy'}};
}
export const pendingOf = it => pending().filter(c => keyOf(targetOf(c)) === keyOf(it));
/** Najpierw treść i zdjęcia, na końcu wpuszczenie: wystawa nie pokaże się przed poprawką. */
export const inOrder = list => { const w = {fields: 0, film: 1, no_photo: 1, frame: 2, review: 3}; return [...list].sort((a, b) => w[a.action] - w[b.action] || a.id - b.id); };
export async function decide(c, ok, note = '') { await api.rpc('panel_decide', {p_change: c.id, p_accept: ok, p_note: note}); c.status = ok ? 'accepted' : 'rejected'; }
export async function withdraw(c) { await api.rpc('panel_withdraw', {p_change: c.id}); await loadChanges(); }
export const undoChange = c => submit(c.action, c.kind, c.item_id, c.before);
export const people = () => api.rpc('panel_people_list');
export const setPerson = (p_email, p_role) => api.rpc('panel_person_set', {p_email, p_role});
export {isCurrent};
