/**
 * Initial tooth-axis estimate from a Model 1 mask using PCA on foreground pixels.
 * PCA gives an orientation only — not a guaranteed anatomical long axis. Never auto-confirmed.
 */
import type { ToothAxis } from "./boneLoss";

export interface PcaResult {
  cx: number; cy: number; angleDeg: number; elongation: number; pixels: number; clipped: boolean;
}

/** PCA on a list of pixel coordinates (exported for testing). */
export function pcaFromPixels(xs: number[], ys: number[]): Omit<PcaResult, "clipped"> | null {
  const n = xs.length;
  if (n < 3) return null;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  sxx /= n; syy /= n; sxy /= n;
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const tr = sxx + syy, det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc, l2 = Math.max(1e-9, tr / 2 - disc);
  return { cx: mx, cy: my, angleDeg: (theta * 180) / Math.PI, elongation: Math.sqrt(l1 / l2), pixels: n };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

export async function pcaFromMask(url: string, W: number, H: number): Promise<PcaResult | null> {
  const img = await loadImage(url);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H).data;
  const xs: number[] = [], ys: number[] = [];
  let clipped = false;
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2)
      if (data[(y * W + x) * 4 + 3] > 20) {
        xs.push(x); ys.push(y);
        if (x <= 1 || y <= 1 || x >= W - 2 || y >= H - 2) clipped = true;
      }
  const r = pcaFromPixels(xs, ys);
  return r ? { ...r, pixels: r.pixels * 4, clipped } : null;
}

/** Point the axis rootward: along (root mean − CEJ mean) when known, else downward in the image. */
export function orientRootward(angleDeg: number, hint?: { x: number; y: number } | null): number {
  const t = (angleDeg * Math.PI) / 180;
  const ref = hint && (hint.x || hint.y) ? hint : { x: 0, y: 1 };
  const d = Math.cos(t) * ref.x + Math.sin(t) * ref.y;
  return d < 0 ? angleDeg + 180 : angleDeg;
}

export const normAngle = (a: number) => ((a % 360) + 360) % 360;

export function axisFromPca(p: PcaResult | null, hint: { x: number; y: number } | null): ToothAxis {
  if (!p) return { cx: 0, cy: 0, angleDeg: 90, source: "none", confirmed: false, unsuitableReason: "Mask could not be read." };
  const reason = p.pixels < 500 ? "Mask too small." : p.clipped ? "Mask is clipped at the image edge." : p.elongation < 1.3 ? "Mask is not elongated enough to estimate an axis." : undefined;
  const angle = normAngle(orientRootward(p.angleDeg, hint));
  const pca = { cx: p.cx, cy: p.cy, angleDeg: angle, elongation: p.elongation, pixels: p.pixels };
  if (reason) return { cx: p.cx, cy: p.cy, angleDeg: 90, source: "none", confirmed: false, unsuitableReason: reason, pca };
  return { cx: p.cx, cy: p.cy, angleDeg: angle, source: "pca", confirmed: false, pca };
}
