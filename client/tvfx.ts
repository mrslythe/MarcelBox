// TV background: colorful blobs under a layer of analog static, scanlines and a rolling bar.
// Static bursts brighter for a moment when the channel changes.

const FRAMES = 8;
const W = 320;
const H = 180;

export function installStatic(): { burst: (ms?: number) => void } {
  const layer = document.createElement('div');
  layer.className = 'tvfx';
  layer.innerHTML = `
    <div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div><div class="blob b4"></div>
    <div class="theme-art"></div><div class="theme-fx"></div>
    <canvas class="noise" width="${W}" height="${H}"></canvas>
    <div class="scanlines"></div><div class="rollbar"></div><div class="vignette"></div>`;
  document.body.prepend(layer);

  const canvas = layer.querySelector('canvas')!;
  const ctx = canvas.getContext('2d')!;

  // Pre-make a few frames of noise, then just flip through them (cheap on any laptop).
  const frames: ImageData[] = [];
  for (let f = 0; f < FRAMES; f++) {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      // A pinch of color in the snow so it mixes with the background.
      const tint = Math.random();
      d[i] = tint < 0.05 ? 255 : v;
      d[i + 1] = tint > 0.95 ? 230 : v;
      d[i + 2] = tint > 0.9 && tint < 0.95 ? 255 : v;
      d[i + 3] = 255;
    }
    frames.push(img);
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let f = 0;
  let last = 0;
  const tick = (t: number) => {
    if (t - last > 50) { // ~20 fps snow, like a real set
      ctx.putImageData(frames[f = (f + 1) % FRAMES], 0, 0);
      last = t;
    }
    requestAnimationFrame(tick);
  };
  ctx.putImageData(frames[0], 0, 0);
  if (!still) requestAnimationFrame(tick);

  let burstTimer: number | undefined;
  return {
    burst(ms = 220) {
      if (still) return;
      layer.classList.add('burst');
      clearTimeout(burstTimer);
      burstTimer = window.setTimeout(() => layer.classList.remove('burst'), ms);
    },
  };
}
