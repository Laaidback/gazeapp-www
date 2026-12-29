// Kadr zdjęcia: te same liczby co `data/PhotoFraming.kt` w aplikacji (test porównuje przykłady z `PhotoFramingTest`).
// Kadr = punkt zdjęcia na środku okna (ułamki zdjęcia) i powiększenie; 1 = najmniejsze, które wypełnia okno.
export const MAX_ZOOM = 4, RATIO_MIN = .55, RATIO_MAX = 3;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CENTER = {x: .5, y: .5, zoom: 1};

/** Początek zdjęcia długości `image` w oknie długości `frame`, gdy punkt `at` ma być na środku. */
export const edge = (at, image, frame) => image <= frame ? (frame - image) / 2 : clamp(frame / 2 - at * image, frame - image, 0);

export function place(c, iw, ih, fw, fh) {
  const scale = Math.max(fw / iw, fh / ih) * clamp(c.zoom, 1, MAX_ZOOM);
  return {scale, left: edge(c.x, iw * scale, fw), top: edge(c.y, ih * scale, fh)};
}

/** Gest: powiększenie `by` wokół punktu okna (`ax`, `ay`) i przesunięcie zdjęcia o `dx`, `dy`. */
export function moved(c, by, dx, dy, ax, ay, iw, ih, fw, fh) {
  const before = place(c, iw, ih, fw, fh), zoom = clamp(clamp(c.zoom, 1, MAX_ZOOM) * by, 1, MAX_ZOOM);
  const scale = Math.max(fw / iw, fh / ih) * zoom, k = scale / before.scale;
  const center = (start, at, pan, image, frame) => {
    const size = image * scale;
    if (size <= frame + 1e-6) return .5;
    return (frame / 2 - clamp(at - (at - start) * k + pan, frame - size, 0)) / size;
  };
  return {x: center(before.left, ax, dx, iw, fw), y: center(before.top, ay, dy, ih, fh), zoom};
}

/**
 * Kadr widoku. Szeroki ekran: własny szeroki → wspólny punkt → kadr z telefonu; telefon: własny → wspólny → środek.
 * (Środek kadru z telefonu w niskim, szerokim oknie ucinał głowy.)
 */
export function cropFor(f, view, wide = false) {
  return (wide && (f?.wide?.[view] || f?.base)) || f?.views?.[view] || f?.base || CENTER;
}
export const ownCrop = (f, view, wide) => (wide ? f?.wide : f?.views)?.[view];

const round = v => Math.round(v * 1e4) / 1e4;
/** Nowa ramka ze zmienionym polem; `null` usuwa. Zwraca `null`, gdy nic nie zostało (zdjęcie ze środka). */
export function withCrop(f, view, wide, crop) {
  const key = wide ? 'wide' : 'views', group = {...f?.[key]};
  if (crop) group[view] = {x: round(crop.x), y: round(crop.y), zoom: round(crop.zoom)}; else delete group[view];
  return tidy({...f, [key]: group});
}
export const withBase = (f, x, y) => tidy({...f, base: {x: round(clamp(x, 0, 1)), y: round(clamp(y, 0, 1)), zoom: 1}});
export const withRatio = (f, r) => tidy({...f, ratio: round(clamp(r, RATIO_MIN, RATIO_MAX))});
function tidy(f) {
  const out = {};
  if (f.base) out.base = f.base;
  for (const k of ['views', 'wide']) if (f[k] && Object.keys(f[k]).length) out[k] = f[k];
  if (f.ratio) out.ratio = f.ratio;
  return Object.keys(out).length ? out : null;
}
