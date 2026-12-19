// The movie poster of the night, drawn on a canvas so the TV and every phone can save it as a
// picture. The backdrop art has no text: title, quotes, faces and credits are drawn on top.
import type { PublicPlayer } from '../shared/protocol.ts';
import type { Poster } from '../shared/poster.ts';
import { avatarSvg } from './common.ts';

export const POSTER_W = 1080;
export const POSTER_H = 1440;

const GOLD = '#f5c542';
const INK = '#16051f';

const FONTS = {
  thriller: { title: "'Abril Fatface', Georgia, serif", accent: '#ff2bd6' },
  comedy: { title: "'Bungee', 'Arial Black', sans-serif", accent: '#ffe14d' },
};
const BODY = "'Nunito', system-ui, sans-serif";

const images = new Map<string, Promise<HTMLImageElement>>();
function load(src: string): Promise<HTMLImageElement> {
  let p = images.get(src);
  if (!p) {
    p = new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('Could not load ' + src.slice(0, 60)));
      img.src = src;
    });
    images.set(src, p);
  }
  return p;
}

/** A player's face as a picture. The page's own HTML parser tidies the markup first (an SVG loaded
 *  as an image must be strict XML), so the face matches what the screens show. */
const faceImage = (p: PublicPlayer) => {
  const el = new DOMParser().parseFromString(avatarSvg(p.color, p.face, p.marks ?? {}), 'text/html').querySelector('svg')!;
  el.setAttribute('width', '248');
  el.setAttribute('height', '248');
  return load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el)));
};

/** Break text into lines no wider than `max`; shrinks the font until it fits in `lines`. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, min: number, max: number, lines: number) {
  for (let s = size; ; s -= 4) {
    ctx.font = font(s);
    const out: string[] = [];
    let line = '';
    for (const word of text.split(/ +/)) { // only plain spaces break a line (credits use no-break spaces)
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width > max && line) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
    const widest = Math.max(...out.map(l => ctx.measureText(l).width));
    if ((out.length <= lines && widest <= max) || s <= min) return { size: s, lines: out.slice(0, lines) };
  }
}

function spaced(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Draw the whole poster into `canvas` (1080×1440). */
export async function drawPoster(canvas: HTMLCanvasElement, poster: Poster, players: PublicPlayer[], date = new Date()) {
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext('2d')!;
  const f = FONTS[poster.style];
  const byId = (id: string) => players.find(p => p.id === id);
  await Promise.all([
    document.fonts.load(`80px ${f.title}`), document.fonts.load(`46px 'Bungee'`), document.fonts.load(`800 30px ${BODY}`), document.fonts.load(`italic 900 30px ${BODY}`),
  ]).catch(() => undefined);
  const [bg, logo, ...faces] = await Promise.all([
    load(`/art/poster/${poster.style}.webp`),
    load('/art/logo.webp').catch(() => null),
    ...[...poster.stars, ...poster.cast].map(id => (byId(id) ? faceImage(byId(id)!).catch(() => null) : Promise.resolve(null))),
  ]);
  const faceOf = new Map([...poster.stars, ...poster.cast].map((id, i) => [id, faces[i]]));

  ctx.drawImage(bg, 0, 0, POSTER_W, POSTER_H);
  // Darken the top and bottom so the words read.
  let g = ctx.createLinearGradient(0, 0, 0, 460);
  g.addColorStop(0, 'rgba(10,2,20,.72)'); g.addColorStop(1, 'rgba(10,2,20,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, POSTER_W, 460);
  g = ctx.createLinearGradient(0, 980, 0, POSTER_H);
  g.addColorStop(0, 'rgba(10,2,20,0)'); g.addColorStop(0.35, 'rgba(10,2,20,.7)'); g.addColorStop(1, 'rgba(10,2,20,.94)');
  ctx.fillStyle = g; ctx.fillRect(0, 980, POSTER_W, POSTER_H - 980);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Presenter line
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.font = `800 24px ${BODY}`;
  spaced(ctx, 9);
  ctx.fillText('MR. ZAM AND WHAMJAM PICTURES PRESENT', POSTER_W / 2, 52);
  spaced(ctx, 0);

  // Blurbs
  poster.blurbs.forEach((b, i) => {
    const x = poster.blurbs.length === 1 ? POSTER_W / 2 : i ? 800 : 280;
    ctx.fillStyle = GOLD;
    ctx.font = `30px ${BODY}`;
    ctx.fillText('★'.repeat(b.stars) + '☆'.repeat(5 - b.stars), x, 100);
    const q = fit(ctx, `“${b.quote}”`, s => `italic 900 ${s}px ${BODY}`, 30, 20, 440, 2);
    ctx.fillStyle = '#fff';
    q.lines.forEach((l, j) => ctx.fillText(l, x, 138 + j * (q.size + 4)));
    ctx.font = `800 19px ${BODY}`;
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillText(`— ${b.by}`.toUpperCase(), x, 142 + q.lines.length * (q.size + 4), 460);
  });

  // Title
  const t = fit(ctx, poster.title.toUpperCase(), s => `${s}px ${f.title}`, 132, 56, 980, 3);
  const lh = t.size * 1.02;
  const top = 222 + (t.lines.length === 1 ? 70 : t.lines.length === 2 ? 30 : 0) + t.size * 0.8;
  t.lines.forEach((l, i) => {
    const y = top + i * lh;
    if (poster.style === 'thriller') {
      ctx.shadowColor = f.accent; ctx.shadowBlur = 34;
      ctx.fillStyle = '#fff';
      ctx.fillText(l, POSTER_W / 2, y);
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2; ctx.strokeStyle = f.accent;
      ctx.strokeText(l, POSTER_W / 2, y);
    } else {
      ctx.lineJoin = 'round';
      ctx.fillStyle = INK; ctx.fillText(l, POSTER_W / 2 + 8, y + 8);
      ctx.lineWidth = 16; ctx.strokeStyle = INK; ctx.strokeText(l, POSTER_W / 2, y);
      ctx.fillStyle = f.accent; ctx.fillText(l, POSTER_W / 2, y);
    }
  });
  ctx.shadowBlur = 0;

  // The star(s), in the spotlight
  const stars = poster.stars.slice(0, 3);
  const size = stars.length === 1 ? 380 : stars.length === 2 ? 300 : 230;
  const cy = 705;
  const glow = ctx.createRadialGradient(POSTER_W / 2, cy, 40, POSTER_W / 2, cy, 330);
  glow.addColorStop(0, 'rgba(255,255,255,.55)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, cy - 340, POSTER_W, 680);
  stars.forEach((id, i) => {
    const x = POSTER_W / 2 + (i - (stars.length - 1) / 2) * (size * 0.95);
    const img = faceOf.get(id);
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14;
    if (img) ctx.drawImage(img, x - size / 2, cy - size / 2, size, size);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  });
  const starNames = stars.map(id => byId(id)?.name ?? '?').join(' & ').toUpperCase();
  const sn = fit(ctx, starNames, s => `${s}px ${f.title}`, 66, 34, 620, 1);
  ctx.font = `${sn.size}px ${f.title}`;
  ctx.lineWidth = 10; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
  ctx.strokeText(sn.lines[0], POSTER_W / 2, cy + size / 2 + 62);
  ctx.fillStyle = '#fff';
  ctx.fillText(sn.lines[0], POSTER_W / 2, cy + size / 2 + 62);

  // Laurels around the star
  const spots = [[140, 600], [940, 600], [140, 830], [940, 830]];
  poster.laurels.slice(0, 4).forEach((l, i) => laurel(ctx, spots[i][0], spots[i][1], l.award, l.name));

  // Tagline
  const tg = fit(ctx, poster.tagline, s => `italic 900 ${s}px ${BODY}`, 40, 26, 900, 1);
  ctx.font = `italic 900 ${tg.size}px ${BODY}`;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 12;
  ctx.fillText(tg.lines[0], POSTER_W / 2, 1035);
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';

  // Cast row
  const cast = poster.cast.slice(0, 9);
  if (cast.length) {
    const cs = Math.min(116, 940 / cast.length - 10);
    cast.forEach((id, i) => {
      const x = POSTER_W / 2 + (i - (cast.length - 1) / 2) * (cs + 10);
      const img = faceOf.get(id);
      if (img) ctx.drawImage(img, x - cs / 2, 1062, cs, cs);
      ctx.font = `900 ${Math.min(22, cs / 4.4)}px ${BODY}`;
      ctx.fillStyle = '#fff';
      ctx.fillText((byId(id)?.name ?? '?').toUpperCase(), x, 1062 + cs + 24, cs + 8);
    });
  }

  // Credits block
  const credits = poster.credits.map(c => `${c.name.toUpperCase()} as ${c.role.toUpperCase()}`.replace(/ /g, '\u00a0')).join('   ·   ');
  const cr = fit(ctx, credits, s => `700 ${s}px ${BODY}`, 21, 13, 960, 3);
  ctx.fillStyle = 'rgba(255,255,255,.78)';
  ctx.font = `900 ${cr.size + 1}px ${BODY}`;
  spaced(ctx, 6);
  const crTop = 1244;
  ctx.fillText('STARRING', POSTER_W / 2, crTop);
  spaced(ctx, 0);
  ctx.font = `700 ${cr.size}px ${BODY}`;
  cr.lines.forEach((l, i) => ctx.fillText(l, POSTER_W / 2, crTop + 28 + i * (cr.size + 5)));

  // Bottom row: rating box, logo, date
  ratingBox(ctx, 48, 1356, poster.rating);
  if (logo) {
    const h = 58, w = (logo.width / logo.height) * h;
    ctx.drawImage(logo, POSTER_W / 2 - w / 2, 1360, w, h);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = `900 22px ${BODY}`;
  spaced(ctx, 3);
  ctx.fillText('ONE NIGHT ONLY', POSTER_W - 48, 1378);
  spaced(ctx, 0);
  ctx.font = `800 18px ${BODY}`;
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.fillText(`${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · ${poster.billing}`.toUpperCase(), POSTER_W - 48, 1406);
  ctx.textAlign = 'center';
}

/** A festival laurel: two leafy branches with the award inside. */
function laurel(ctx: CanvasRenderingContext2D, x: number, y: number, award: string, name: string) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,2,20,.45)';
  ctx.beginPath(); ctx.ellipse(x, y, 98, 84, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = GOLD;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 + side * (0.35 + i * 0.27);
      const lx = x + Math.cos(a) * 92, ly = y + Math.sin(a) * 78 - 6;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(a + (side > 0 ? -0.9 : 0.9) + Math.PI / 2);
      ctx.beginPath(); ctx.ellipse(0, 0, 6, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  ctx.textAlign = 'center';
  ctx.font = `900 13px ${BODY}`;
  spaced(ctx, 2);
  ctx.fillText('WHAMMY', x, y - 30, 120);
  spaced(ctx, 0);
  const t = fit(ctx, award.toUpperCase(), s => `900 ${s}px ${BODY}`, 21, 14, 140, 2);
  ctx.fillStyle = '#fff';
  t.lines.forEach((l, i) => ctx.fillText(l, x, y - 6 + i * (t.size + 2)));
  ctx.fillStyle = GOLD;
  const n = fit(ctx, name.toUpperCase(), s => `800 ${s}px ${BODY}`, 17, 10, 108, 2);
  n.lines.forEach((l, i) => ctx.fillText(l, x, y + 8 + t.lines.length * (t.size + 2) + i * (n.size + 1), 110));
  ctx.restore();
}

/** The "Rated W" box. */
function ratingBox(ctx: CanvasRenderingContext2D, x: number, y: number, reason: string) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.strokeRect(x, y, 300, 62);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, 62, 62);
  ctx.fillStyle = INK;
  ctx.font = `46px 'Bungee', 'Arial Black', sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('W', x + 31, y + 49);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = `900 17px ${BODY}`;
  ctx.fillText('RATED W FOR WHAMJAM', x + 74, y + 23, 216);
  const r = fit(ctx, reason, s => `700 ${s}px ${BODY}`, 14, 10, 216, 2);
  r.lines.forEach((l, i) => ctx.fillText(l, x + 74, y + 41 + i * (r.size + 2)));
  ctx.restore();
}

export const posterFileName = (date = new Date()) => `whamjam-${date.toISOString().slice(0, 10)}.png`;

/** Save the poster: the share sheet where there is one (phones over https), else a download. */
export async function savePoster(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
  if (!blob) return;
  const file = new File([blob], posterFileName(), { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: 'WHAMJAM: the movie' }); return; } catch (e) {
      if ((e as Error).name === 'AbortError') return; // they closed the share sheet
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
