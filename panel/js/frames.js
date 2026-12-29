// Kadry: wszystkie widoki zdjęcia naraz na telefonach, foldable i tablecie. Wymiary jak w aplikacji (dp).
import {h, part, raw} from './dom.js';
import {clamp, place, moved, cropFor, ownCrop, withCrop, withBase, withRatio, RATIO_MIN, RATIO_MAX} from './crop.js';
import * as store from './store.js';

const VIEWS = {
  exhibition: [['hero', 'Wystawa dnia', '--pink'], ['detail', 'Szczegóły wystawy', '--blue'], ['rail', 'Celka wertykalna', '--green'], ['row', 'Celka horyzontalna', '--orange']],
  venue: [['detail', 'Szczegóły muzeum', '--blue'], ['thumb', 'Lista miejsc', '--orange']],
};
const PAGE = 640; // treść na szerokim ekranie (`pageWidth`)
const DEVS = [
  {n: 'Galaxy S23', w: 360, h: 780, s: .5}, {n: 'Pixel', w: 393, h: 852, s: .5}, {n: 'Duży telefon', w: 430, h: 932, s: .5},
  {n: 'Foldable rozłożony', w: 850, h: 880, s: .24}, {n: 'Tablet pionowo', w: 800, h: 1280, s: .24}, {n: 'Tablet poziomo', w: 1280, h: 800, s: .24},
];
DEVS.forEach(d => { d.wide = d.w > PAGE; });
const hasWide = v => v === 'hero' || v === 'detail', num = v => v.toFixed(2).replace('.', ',');
// Fala jak w aplikacji (`waveOffset`, amplituda 10 dp); tu stoi.
const wave = (x, seed) => .64 * Math.sin(2 * Math.PI * x * 1.1 + seed) + .36 * Math.sin(2 * Math.PI * x * 2.3 + 1.3 + seed * 1.7);
function wavy(top, bottom, seed) {
  const pts = []; for (let i = 0; i <= 40; i++) pts.push(`${i * 2.5}% ${(top * (1 + wave(i / 40, seed))).toFixed(2)}px`);
  for (let i = 40; i >= 0; i--) pts.push(`${i * 2.5}% calc(100% - ${(bottom * (1 - wave(i / 40, 0))).toFixed(2)}px)`);
  return `polygon(${pts.join(',')})`;
}
let shownDev = 0, stop = null;

/** @param onChange przy każdym ruchu, @param onDone po puszczeniu */
export function boards(it, url, onChange, onDone) {
  stop?.disconnect();
  let size = null, rafId = 0;
  const wins = [], fits = [], ctls = [], views = VIEWS[it.kind], color = Object.fromEntries(views.map(v => [v[0], v[2]]));
  const get = () => store.frameOf(url), put = f => { store.setFrame(url, f); paint(); onChange(); };
  const watch = stop = new ResizeObserver(() => { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(paint); });
  const broken = '<div class="err">Zdjęcie się nie wczytało</div>';
  const picture = box => {
    const img = h`<img alt="" referrerpolicy="no-referrer" src="${url}">`;
    img.onload = () => { size = [img.naturalWidth, img.naturalHeight]; paint(); };
    img.onerror = () => { img.remove(); if (!box.querySelector('.err')) box.append(h`${raw(broken)}`); };
    box.prepend(img); return img;
  };

  function windowFor(v, node, dev) {
    const wide = DEVS[dev].wide && hasWide(v), w = {v, node, dev, wide, img: picture(node)};
    node.tabIndex = 0; node.setAttribute('role', 'group'); node.setAttribute('aria-label', 'Kadr. Strzałki przesuwają, plus i minus przybliżają.');
    w.act = (by, dx, dy, ax, ay) => {
      if (!size) return;
      const fw = node.clientWidth, fh = node.clientHeight;
      put(withCrop(get(), v, wide, moved(cropFor(get(), v, wide), by, dx, dy, ax ?? fw / 2, ay ?? fh / 2, size[0], size[1], fw, fh)));
    };
    node.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('.grip')) return;
      node.setPointerCapture(e.pointerId); node.classList.add('drag'); let x = e.clientX, y = e.clientY, went = false;
      const mv = e => { if (e.clientX === x && e.clientY === y) return; went = true; w.act(1, e.clientX - x, e.clientY - y); x = e.clientX; y = e.clientY; };
      node.addEventListener('pointermove', mv);
      node.addEventListener('lostpointercapture', () => { node.classList.remove('drag'); node.removeEventListener('pointermove', mv); if (went) onDone(); }, {once: true});
    });
    node.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); const r = node.getBoundingClientRect(); w.act(Math.exp(-e.deltaY / 200), 0, 0, e.clientX - r.left, e.clientY - r.top);
    }, {passive: false});
    node.addEventListener('keydown', e => {
      const k = {ArrowLeft: [1, 8, 0], ArrowRight: [1, -8, 0], ArrowUp: [1, 0, 8], ArrowDown: [1, 0, -8], '+': [1.08, 0, 0], '=': [1.08, 0, 0], '-': [1 / 1.08, 0, 0]}[e.key];
      if (k && e.target === node && !e.metaKey && !e.ctrlKey) { e.preventDefault(); w.act(...k); onDone(); }
    });
    wins.push(w); watch.observe(node); return w;
  }

  function wholePhoto(width) {
    const n = h`<section class="view"><header><h2>Wspólny kadr</h2><p class="small">Kliknij najważniejsze miejsce. Obejmuje widoki bez własnego kadru.</p></header>
      <div class="whole" style="width:${width}px;height:${Math.round(width * .66)}px"></div><div class="state"><span></span><button class="link">Od nowa</button></div></section>`;
    const box = n.querySelector('.whole'), img = picture(box);
    const at = e => { if (!size) return; const r = box.getBoundingClientRect(); put(withBase(get(), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)); };
    box.onpointerdown = e => { if (e.button) return; box.setPointerCapture(e.pointerId); at(e); box.onpointermove = at; };
    box.onlostpointercapture = () => { box.onpointermove = null; onDone(); };
    const again = n.querySelector('.link'); again.onclick = () => { put(null); fits.forEach(f => f()); paint(); onDone(); };
    ctls.push(() => {
      again.hidden = !get(); n.querySelector('.state span').textContent = 'Obrysy: ' + DEVS[shownDev].n;
      if (!size) return;
      const [iw, ih] = size, W = Math.min(width, 330 * iw / ih);
      Object.assign(box.style, {width: W + 'px', height: W * ih / iw + 'px'}); Object.assign(img.style, {width: '100%', height: '100%', left: 0, top: 0});
      box.querySelectorAll('.box,.pt').forEach(x => x.remove());
      // Obrysy tylko jednego ekranu: wszystkie naraz byłyby nieczytelne.
      for (const w of wins) if (w.rect && w.dev === shownDev) box.append(h`<div class="box" style="border-color:var(${color[w.v]});left:${w.rect[0] * 100}%;top:${w.rect[1] * 100}%;width:${w.rect[2] * 100}%;height:${w.rect[3] * 100}%"></div>`);
      const b = get()?.base || {x: .5, y: .5}; box.append(h`<div class="pt" style="left:${b.x * 100}%;top:${b.y * 100}%"></div>`);
    });
    return n;
  }

  function control([v, name, col], wide) {
    const label = name + (wide ? ', szeroki ekran' : '');
    const n = h`<div class="ctl"><h3><i class="dot" style="background:var(${col})"></i>${label}</h3><div class="zoom"><span>Zoom</span><input type="range" min="1" max="4" step="0.01" aria-label="Zoom: ${label}"><output></output></div><div class="state"><span></span><button class="link">Wróć do wspólnego</button></div></div>`;
    const r = n.querySelector('input'), back = n.querySelector('.link');
    r.oninput = () => wins.find(w => w.v === v && w.wide === wide)?.act(r.value / cropFor(get(), v, wide).zoom, 0, 0);
    r.onchange = onDone;
    back.onclick = () => { put(withCrop(get(), v, wide, null)); onDone(); };
    ctls.push(() => {
      const own = !!ownCrop(get(), v, wide), z = cropFor(get(), v, wide).zoom; r.value = z; n.querySelector('output').textContent = '×' + z.toFixed(1).replace('.', ',');
      n.style.display = wide && !own ? 'none' : ''; n.querySelector('.state span').textContent = own ? 'Własny kadr' : 'Wspólny kadr'; back.hidden = !own;
    });
    return n;
  }

  // Wysokość zdjęcia na szczegółach jak `heroSize`: telefon do 85% okna, szeroki ekran do 56%.
  function detailHeight(d) {
    const r = get()?.ratio;
    if (it.kind === 'venue') return r ? Math.min(d.w / r, d.h * (d.wide ? .56 : .85)) : d.h * .56;
    return Math.min(d.w / (r || .9), d.h * (d.wide ? .56 : .85));
  }
  function device(i) {
    const d = DEVS[i], s = d.s, px = v => Math.round(v * s) + 'px', title = store.name(it), ven = it.kind === 'venue' ? it.row.district : store.venueOf(it)?.name, page = Math.min(d.w, PAGE);
    const n = h`<section class="dev" style="--s:${s};width:${px(d.w)}"><p><b>${d.n}</b>${d.w} × ${d.h} dp</p></section>`;
    const lab = v => { const l = h`<div class="lab"><i class="dot" style="background:var(${color[v]})"></i><span>${views.find(x => x[0] === v)[1]} <span class="r"></span></span></div>`; n.append(l); return l; };
    const add = (v, node) => { n.append(node); return windowFor(v, node.querySelector('.win'), i); };
    const texts = big => part`<p class="${big ? 't-hero' : 't-title'}">${title}</p><p class="ven">${ven}</p>`;
    n.onpointerenter = () => { if (shownDev !== i) { shownDev = i; paint(); } };
    if (it.kind === 'exhibition') {
      lab('hero');
      add('hero', h`<div class="scr"><div class="win" style="height:${px(d.wide ? Math.max(300, d.h * .45) : 300)};clip-path:${wavy(10 * s, 10 * s, 2.1)}"></div><div class="tx" style="width:${px(page)};margin:0 auto">${texts(true)}</div></div>`);
    }
    const ratio = lab('detail').querySelector('.r');
    const grip = d.wide ? '' : raw('<button class="grip" aria-label="Zmień proporcję zdjęcia (strzałki w górę i w dół)" title="Ciągnij, żeby zmienić proporcję"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#17161D" stroke-width="2"><path d="M7 1v12M3.5 4.5 7 1l3.5 3.5M3.5 9.5 7 13l3.5-3.5"/></svg></button>');
    const w = add('detail', h`<div class="scr"><div class="win">${grip}</div><div class="sheet" style="clip-path:${wavy(10 * s, 0, 0)}"><div style="max-width:${px(PAGE - 48)};margin:0 auto">${texts(true)}</div></div></div>`), g = w.node.querySelector('.grip');
    const fit = () => { const H = detailHeight(d); w.node.style.height = px(H); ratio.textContent = num(d.w / H) + ' : 1'; }; fits.push(fit); fit();
    if (g) {
      const set = H => { put(withRatio(get(), clamp(d.w / clamp(H / s, 60, d.h * .85), RATIO_MIN, RATIO_MAX))); fits.forEach(f => f()); paint(); };
      g.onpointerdown = e => { e.stopPropagation(); g.setPointerCapture(e.pointerId); const y = e.clientY, H = w.node.clientHeight; g.onpointermove = e => set(H + e.clientY - y); };
      g.onlostpointercapture = () => { g.onpointermove = null; onDone(); };
      g.onkeydown = e => { const k = {ArrowUp: -4, ArrowDown: 4}[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); set(w.node.clientHeight + k); onDone(); } };
    }
    if (it.kind === 'exhibition') {
      const cell = (v, short, node) => { const c = h`<div><div class="lab"><i class="dot" style="background:var(${color[v]})"></i>${short}</div></div>`; c.append(node); windowFor(v, node.querySelector('.win'), i); return c; };
      const pair = h`<div class="pair"></div>`;
      pair.append(cell('rail', 'Wertykalna', h`<div class="card tall"><div class="win" style="height:${px(200)}"></div><div class="txt">${texts(false)}</div></div>`),
        cell('row', 'Horyzontalna', h`<div class="card row" style="width:${px(page - 32)}"><div class="win"></div><div class="txt">${texts(false)}</div></div>`));
      n.append(pair);
    } else {
      lab('thumb');
      add('thumb', h`<div class="card" style="width:${px(page - 32)};display:grid;grid-template-columns:${px(84)} 1fr;gap:${px(16)};padding:${px(10)};align-items:center;border-radius:${px(20)}"><div class="win" style="height:${px(84)};border-radius:${px(12)}"></div><div style="min-width:0">${texts(false)}</div></div>`);
    }
    return n;
  }
  function paint() {
    if (size) for (const w of wins) {
      const fw = w.node.clientWidth, fh = w.node.clientHeight; if (!fw || !fh) continue;
      const p = place(cropFor(get(), w.v, w.wide), size[0], size[1], fw, fh);
      Object.assign(w.img.style, {width: size[0] * p.scale + 'px', height: size[1] * p.scale + 'px', left: p.left + 'px', top: p.top + 'px'});
      w.rect = [-p.left / p.scale / size[0], -p.top / p.scale / size[1], fw / p.scale / size[0], fh / p.scale / size[1]];
    }
    ctls.forEach(f => f());
  }

  const b = h`<div class="board"><div class="left"></div><div class="right"></div></div>`, left = b.firstChild, right = b.lastChild;
  const group = (title, note, ids) => { const g = h`<section class="group"><header><div><h2>${title}</h2><p class="small">${note}</p></div></header><div class="devs"></div></section>`; g.lastChild.append(...ids.map(device)); right.append(g); };
  group('Telefony', 'Przeciągnij zdjęcie na dowolnym ekranie. Kadr zmieni się na wszystkich telefonach.', [0, 1, 2]);
  group('Foldable i tablet', 'Biorą wspólny kadr. Przeciągnięcie tutaj zmienia tylko szerokie ekrany.', [3, 4, 5]);
  left.append(wholePhoto(330)); for (const v of views) { left.append(control(v, false)); if (hasWide(v[0])) left.append(control(v, true)); }
  paint(); return b;
}

/** Same kadry telefonu, bez edycji: porównanie „teraz” i „propozycja”. */
export function miniature(kind, url, f) {
  const n = h`<div class="minis"></div>`;
  for (const [v, name] of VIEWS[kind === 'venue' ? 'venue' : 'exhibition']) {
    const [w, hh] = {hero: [150, 125], detail: [150, clamp(150 / (f?.ratio || (kind === 'venue' ? .82 : .9)), 50, 270)], rail: [78, 100], row: [70, 70], thumb: [70, 70]}[v];
    const box = h`<div class="win" style="width:${w}px;height:${Math.round(hh)}px;cursor:default;border-radius:8px"><img alt="" referrerpolicy="no-referrer" src="${url}"></div>`, img = box.firstChild;
    img.onload = () => { const p = place(cropFor(f, v), img.naturalWidth, img.naturalHeight, w, Math.round(hh)); Object.assign(img.style, {width: img.naturalWidth * p.scale + 'px', height: img.naturalHeight * p.scale + 'px', left: p.left + 'px', top: p.top + 'px'}); };
    const cell = h`<figure><figcaption class="small">${name}</figcaption></figure>`; cell.prepend(box); n.append(cell);
  }
  return n;
}
