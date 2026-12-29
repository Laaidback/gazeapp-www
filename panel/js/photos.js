import {h, part, web} from './dom.js';
import {photoFields, reorder} from './model.js';
import * as store from './store.js';

/** Galeria muzeum: kolejność przeciąganiem albo strzałkami, pierwsze = główne. */
export function gallery(it, sel, pick) {
  const ps = store.photos(it), g = h`<div class="gal"></div>`; let from = null;
  const move = (a, b) => { const n = reorder(ps, a, b); if (n !== ps) { store.setFields(it, photoFields(n)); pick(b, true); } };
  ps.forEach((p, i) => {
    const n = h`<div class="ph ${i === sel ? 'sel' : ''}" draggable="true"><button class="pick" aria-label="Pokaż zdjęcie ${i + 1}"><img alt="" loading="lazy" referrerpolicy="no-referrer" src="${p.url}"></button><div class="foot">${i ? part`<button class="link">Ustaw główne</button>` : part`<span class="badge">Główne</span>`}<span class="arr"><button aria-label="Wcześniej">‹</button><button aria-label="Później">›</button></span></div></div>`;
    n.querySelector('.pick').onclick = () => pick(i, false);
    const l = n.querySelector('.link'); if (l) l.onclick = () => move(i, 0);
    const [a, b] = n.querySelectorAll('.arr button'); a.disabled = !i; b.disabled = i === ps.length - 1; a.onclick = () => move(i, i - 1); b.onclick = () => move(i, i + 1);
    n.ondragstart = e => { from = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', i); n.classList.add('moving'); };
    n.ondragend = () => { from = null; n.classList.remove('moving'); g.querySelectorAll('.over').forEach(x => x.classList.remove('over')); };
    n.ondragover = e => { if (from !== null) { e.preventDefault(); n.classList.add('over'); } };
    n.ondragleave = () => n.classList.remove('over');
    n.ondrop = e => { e.preventDefault(); if (from !== null) move(from, i); };
    g.append(n);
  });
  return g;
}

/**
 * Nowy adres zdjęcia głównego. `why`: none / dead / change. Martwe główne wypada, sprawne zostaje w galerii muzeum.
 * @param done po wstawieniu, @param skip przełącza „bez zdjęcia” (null = bez tej opcji)
 */
export function addPhoto(it, why, done, skip) {
  const out = store.noPhoto.has(it.kind + ':' + it.id), src = web(it.row.source_url || it.row.website);
  const head = {none: 'Nie ma zdjęcia', dead: 'Zdjęcie przestało działać', change: 'Inne zdjęcie'}[why];
  const n = h`<div class="fix"><div><h2>${head}</h2>${why === 'change' ? '' : part`<p class="small" style="margin-top:4px">${out ? 'Oznaczone jako „bez zdjęcia”. Nie liczy się na liście.' : 'W aplikacji jest teraz kolorowy plakat zamiast zdjęcia.'}</p>`}</div>
    <form class="form" style="grid-template-columns:1fr"><label><span>Adres zdjęcia</span><input type="url" name="url" placeholder="https://"></label><label><span>Podpis</span><input name="credit"></label></form>
    <p class="small" role="status"></p><div class="acts"><button class="go" disabled>Dodaj zdjęcie</button></div></div>`;
  if (src) n.firstChild.after(h`<p><a href="${src}" target="_blank" rel="noreferrer" style="color:var(--blue)">Otwórz stronę ${it.kind === 'venue' ? 'muzeum' : 'wystawy'}</a> i skopiuj adres zdjęcia.</p>`);
  const u = n.querySelector('[name=url]'), c = n.querySelector('[name=credit]'), st = n.querySelector('[role=status]'), go = n.querySelector('.go');
  c.value = 'mat. instytucji';
  n.querySelector('form').onsubmit = e => { e.preventDefault(); if (!go.disabled) go.click(); };
  u.oninput = () => {
    n.querySelector('.prev')?.remove(); go.disabled = true; const url = u.value.trim(); st.textContent = '';
    if (!url) return;
    if (!url.startsWith('https://')) { st.textContent = 'Adres musi zaczynać się od https://.'; return; }
    st.textContent = 'Sprawdzam adres…';
    const i = new Image(); i.className = 'prev'; i.alt = 'Podgląd'; i.referrerPolicy = 'no-referrer';
    i.onload = () => { if (u.value.trim() !== url) return; st.textContent = `${i.naturalWidth} × ${i.naturalHeight} px${i.naturalWidth < 1000 ? '. Małe, na dużym ekranie będzie nieostre.' : ''}`; st.after(i); go.disabled = false; };
    i.onerror = () => { if (u.value.trim() === url) st.textContent = 'Pod tym adresem nie ma zdjęcia.'; };
    i.src = url;
  };
  go.onclick = () => {
    const url = u.value.trim(), old = store.photos(it), rest = it.kind === 'venue' ? (why === 'dead' ? old.slice(1) : old) : old.slice(1);
    store.setFields(it, photoFields([{url, credit: c.value.trim() || null}, ...rest.filter(p => p.url !== url)])); done(url);
  };
  if (skip) { const b = h`<button class="link">${out ? 'Przywróć na listę' : 'Zostaw bez zdjęcia'}</button>`; b.onclick = () => skip(!out); n.querySelector('.acts').append(b); }
  return n;
}
