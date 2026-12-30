// Czyste reguły panelu: co się zmieniło, co wysłać, co pokazać na listach. Bez DOM i sieci.
export const PHOTO_FIELDS = ['photo_url', 'photo_credit', 'photos'];
export const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
// Kolejność kluczy w jsonb nie ma znaczenia; brak = null.
const norm = v => v == null ? null : Array.isArray(v) ? v.map(norm) : typeof v === 'object' ? Object.keys(v).sort().map(k => [k, norm(v[k])]) : v;

export const keyOf = it => it.kind + ':' + it.id;
export const titleOf = (it, draft = {}) => (it.kind === 'venue' ? draft.name ?? it.row.name : draft.title ?? it.row.title);

/** Zdjęcia po kolei: główne, potem galeria bez powtórzeń (jak `photoGallery` w aplikacji). */
export function photosOf(row) {
  const all = [...(row.photo_url ? [{url: row.photo_url, credit: row.photo_credit}] : []), ...(row.photos || [])];
  return all.filter((p, i) => p?.url && all.findIndex(q => q?.url === p.url) === i);
}
/** Główne + galeria: zawsze razem, żeby podpis autora nie rozjechał się ze zdjęciem. */
export function photoFields(list) {
  const [main, ...rest] = list;
  return {photo_url: main?.url ?? null, photo_credit: main?.credit ?? null, photos: rest};
}
export function reorder(list, from, to) {
  if (from === to || to < 0 || to >= list.length) return list;
  const out = [...list]; out.splice(to, 0, out.splice(from, 1)[0]); return out;
}

/** Wiersz z niezapisanymi zmianami. */
export const merged = (it, draft) => ({...it.row, ...draft});

/**
 * Pola do wysłania. Pole równe wierszowi odpada, chyba że źródło zmieniło się po poprawce — wtedy zapis tej samej
 * wartości znaczy „zostaw moje” i gasi uwagę. Zdjęcia idą wszystkie trzy albo wcale.
 */
export function toSave(it, draft = {}, edits = {}) {
  const out = {};
  for (const [f, v] of Object.entries(draft)) if (!same(v, it.row[f]) || edits[f]?.source_changed_at) out[f] = v;
  if (PHOTO_FIELDS.some(f => f in out)) for (const f of PHOTO_FIELDS) out[f] = f in draft ? draft[f] : it.row[f] ?? (f === 'photos' ? [] : null);
  return out;
}

/** Błąd formularza po polsku albo null. */
export function problem(it, draft = {}) {
  const r = merged(it, draft), text = v => typeof v === 'string' && v.trim();
  const url = v => /^https:\/\/\S+$/.test(v || ''), web = v => /^https?:\/\/\S+$/.test(v || '');
  if (it.kind === 'venue') {
    for (const [f, n] of [['name', 'Nazwa'], ['address', 'Adres'], ['hours', 'Godziny'], ['prices', 'Ceny'], ['description', 'Opis']]) if (!text(r[f])) return `${n}: pole nie może być puste.`;
    if (!web(r.website)) return 'Strona: podaj pełny adres, z https://.';
  } else {
    if (!text(r.title)) return 'Tytuł: pole nie może być puste.';
    if (!text(r.description)) return 'Opis: pole nie może być puste.';
    if (!r.start_date) return 'Od: podaj datę.';
    if (r.end_date === '') return 'Do: podaj datę albo zaznacz „Bez daty końca”.';
    if (r.end_date && r.end_date < r.start_date) return 'Data końca jest przed datą początku.';
    if (r.price !== null && !text(r.price)) return 'Cena: wpisz cenę albo wybierz „Wstęp wolny”.';
    if (!web(r.source_url)) return 'Strona wystawy: podaj pełny adres, z https://.';
  }
  if (r.ticket_url && !url(r.ticket_url)) return 'Kasa online: podaj pełny adres, z https://, albo zostaw puste.';
  if (PHOTO_FIELDS.some(f => f in draft) && photosOf(r).some(p => !url(p.url))) return 'Adres zdjęcia musi zaczynać się od https://.';
  return null;
}

/** `status` zdjęcia głównego z `check.js`: ok / dead / unknown / undefined (jeszcze niesprawdzone). */
export function photoProblem(row, status) {
  const url = photosOf(row)[0]?.url;
  return !url ? 'none' : status(url) === 'dead' ? 'dead' : null;
}
export const isCurrent = (row, today) => !row.end_date || row.end_date >= today;

export const plural = (n, one, few, many) => n === 1 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? few : many;
export const day = iso => iso ? iso.split('-').reverse().join('.') : '';
