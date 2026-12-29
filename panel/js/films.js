// Zakładka „Filmy”: kandydaci po kolei, wystawy bez filmu, filmy w aplikacji.
import {h, part} from './dom.js';
import {day} from './model.js';
import {embed, platform, tidyFilm, cleanUrl, length, looksVertical} from './film.js';
import * as store from './store.js';

/** Odtwarzacz albo sam link. YouTube nie gra bez informacji, z jakiej strony jest osadzony, stąd własne `referrerpolicy`. */
export function player(url, vertical) {
  const src = embed(url), n = h`<div class="player ${vertical ? 'tall' : ''}"></div>`;
  if (src) n.append(h`<iframe src="${src}" title="Film" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"></iframe>`);
  else n.append(h`<p class="small">Tego adresu nie da się odtworzyć w panelu.</p>`);
  return n;
}
/**
 * Instagram i TikTok często nie grają w cudzej stronie. Jedno okno obok panelu, używane ponownie dla każdego filmu;
 * `opener` odcięty, żeby obca strona nie mogła podmienić panelu.
 */
export function beside(url) {
  const w = 460, hh = Math.min(screen.availHeight, 900), left = Math.max(0, Math.min(window.screenX + window.outerWidth - w, screen.availWidth - w));
  const win = window.open('', 'gaze-film', `width=${w},height=${hh},left=${left},top=${window.screenY}`);
  if (!win) { window.open(url, '_blank', 'noopener,noreferrer'); return; }
  try { win.opener = null; win.document.write('<meta name="referrer" content="no-referrer">'); } catch { /* okno pokazuje już obcą stronę */ }
  win.location.href = url; win.focus();
}
const facts = (url, d) => part`<p><b>${d.author || 'Autor nieznany'}</b></p><p class="small">${[platform(url), d.vertical ? 'pionowy' : 'poziomy', length(d.seconds)].filter(Boolean).join(' · ')}</p><p><a href="${url}" target="_blank" rel="noreferrer" style="color:var(--blue)">Otwórz oryginał</a></p>`;

/** Formularz adresu; `now` = film do poprawienia albo null. */
function filmForm(now, label, save) {
  const f = h`<form class="form" style="grid-template-columns:1fr 1fr"><label class="full"><span>Adres filmu</span><input type="url" name="url" placeholder="https://"></label><label><span>Autor albo konto</span><input name="author" placeholder="@konto"></label><label><span>Długość w sekundach</span><input type="number" name="seconds" min="1" max="99999" placeholder="nieznana"></label>
    <label class="check full"><input type="checkbox" name="vertical"> Film pionowy</label><p class="error full" role="status"></p><div class="acts full"><button class="go">${label}</button></div></form>`;
  if (now) { f.url.value = now.url; f.author.value = now.author || ''; f.seconds.value = now.seconds || ''; f.vertical.checked = !!now.vertical; }
  f.url.oninput = () => { f.vertical.checked = looksVertical(f.url.value); };
  f.onsubmit = e => { e.preventDefault(); const url = cleanUrl(f.url.value); if (!url) { f.querySelector('.error').textContent = 'Podaj pełny adres, z https://.'; return; } save(tidyFilm({url, author: f.author.value, vertical: f.vertical.checked, seconds: f.seconds.value})); };
  return f;
}

/** @param tab new / none / has, @param decide({url, status, film}, drugi?) zapisuje i idzie dalej */
export function filmView(it, tab, decide) {
  const r = it.row, c = store.toWatch(it)[0], shown = r.film, n = h`<div class="film"></div>`, side = h`<div class="side"></div>`;
  const what = h`<p class="small">${[store.venueOf(it)?.name, store.cityOf(it), `${day(r.start_date)} – ${r.permanent ? 'wystawa stała' : r.end_date ? day(r.end_date) : 'bez daty końca'}`].join(' · ')}</p>`;
  if (tab === 'new' && c) {
    n.append(player(c.url, c.data.vertical)); side.append(what, h`<div>${facts(c.url, c.data)}</div>`, h`<p>${r.description}</p>`);
    if (shown) side.append(h`<p class="note now">W aplikacji jest już inny film: <a href="${shown.url}" target="_blank" rel="noreferrer">${shown.author || platform(shown.url)}</a>. Przyjęcie go zastąpi.</p>`);
    const acts = h`<div class="acts"><button class="go main" data-key="p">Pokaż w aplikacji <kbd>P</kbd></button><button class="go plain" data-key="o">Odrzuć <kbd>O</kbd></button><button class="go plain" data-key="w">Obejrzyj obok <kbd>W</kbd></button><button class="link">Wklej inny adres</button></div>`;
    acts.children[0].onclick = () => decide([{url: c.url, status: 'accepted', film: tidyFilm({url: c.url, ...c.data})}]);
    acts.children[1].onclick = () => decide([{url: c.url, status: 'rejected', film: shown?.url === c.url ? null : shown ?? null}]);
    acts.children[2].onclick = () => beside(c.url);
    acts.children[3].onclick = () => { acts.children[3].remove(); const f = filmForm(null, 'Pokaż ten film', film => decide([...(film.url === c.url ? [] : [{url: c.url, status: 'rejected', film: shown ?? null}]), {url: film.url, status: 'accepted', film}])); side.append(f); f.url.focus(); };
    side.append(acts, h`<p class="small">Filmy, które oceniają wystawę, odrzucamy. Instagram i TikTok często nie grają w panelu: „Obejrzyj obok” otwiera je w małym oknie. Skróty działają po kliknięciu poza odtwarzaczem.</p>`);
  } else if (tab === 'has' && shown) {
    n.append(player(shown.url, shown.vertical)); side.append(what, h`<div>${facts(shown.url, shown)}</div>`);
    side.append(filmForm(shown, 'Zapisz', film => decide([{url: film.url, status: 'accepted', film}])));
    const b = h`<button class="link" style="justify-self:start">Usuń film z aplikacji</button>`; b.onclick = () => decide([{url: shown.url, status: 'rejected', film: null}]); side.append(b);
  } else {
    const q = encodeURIComponent(`${r.title} ${store.venueOf(it)?.name || ''} wystawa`);
    side.append(what, h`<p>Poszukaj: ${[['YouTube', 'https://www.youtube.com/results?search_query='], ['TikTok', 'https://www.tiktok.com/search?q='], ['Google', 'https://www.google.com/search?tbm=vid&q=']].map(([l, u], i) => part`${i ? ', ' : ''}<a href="${u + q}" target="_blank" rel="noreferrer" style="color:var(--blue)">${l}</a>`)}</p>`, filmForm(null, 'Pokaż w aplikacji', film => decide([{url: film.url, status: 'accepted', film}])));
  }
  n.append(side); return n;
}
