/** Draws the annotated X-ray on a canvas in original image pixel coordinates (so overlays stay aligned). */
import { axisUnit, projectFrom, type ToothMeasurement } from "@/data/boneLoss";
import type { DemoResults, LandmarkKind } from "@/data/demoResults";

const KIND_COLOR: Record<LandmarkKind, string> = {
  cej: "#FFD600",
  apex: "#39FF14",
  crest: "#FF2020",
};
const SIDE = { mesial: "#38bdf8", distal: "#f97316" };

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

export async function originalJpeg(r: DemoResults): Promise<string> {
  const img = await load(r.imageUrl);
  const c = document.createElement("canvas"); c.width = r.imageWidth; c.height = r.imageHeight;
  c.getContext("2d")!.drawImage(img, 0, 0, r.imageWidth, r.imageHeight);
  return c.toDataURL("image/jpeg", 0.9);
}

export async function annotatedJpeg(r: DemoResults, ms: ToothMeasurement[]): Promise<string> {
  const W = r.imageWidth, H = r.imageHeight;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.drawImage(await load(r.imageUrl), 0, 0, W, H);
  const s = Math.max(W, H) / 1000; // stroke scale
  // Approved segmentation only
  for (const t of r.teeth.filter((x) => x.approved)) {
    g.globalAlpha = 0.45; g.drawImage(await load(t.overlayUrl), 0, 0, W, H); g.globalAlpha = 1;
  }
  // Confirmed axes + geometry
  for (const t of r.teeth) {
    const a = r.axes?.[t.toothId];
    if (!a?.confirmed || a.source === "none") continue;
    const u = axisUnit(a); const half = Math.hypot(t.bbox[2] - t.bbox[0], t.bbox[3] - t.bbox[1]) * 0.55;
    g.strokeStyle = "#ffffff"; g.lineWidth = 3 * s; g.setLineDash([16 * s, 9 * s]);
    g.beginPath(); g.moveTo(a.cx - u.x * half, a.cy - u.y * half); g.lineTo(a.cx + u.x * half, a.cy + u.y * half); g.stroke();
    g.setLineDash([]);
    const m = ms.find((x) => x.toothId === t.toothId);
    for (const side of [m?.mesial, m?.distal]) {
      if (!side || side.status !== "ok" || !side.cej || !side.bone || !side.selected) continue;
      const col = SIDE[side.side]; const pb = projectFrom(side.cej, side.bone, u); const pr = projectFrom(side.cej, side.selected.root, u);
      g.strokeStyle = col;
      g.lineWidth = 3 * s; g.setLineDash([3 * s, 6 * s]); g.beginPath(); g.moveTo(side.cej.x, side.cej.y); g.lineTo(pr.x, pr.y); g.stroke();
      g.setLineDash([]); g.lineWidth = 5 * s; g.beginPath(); g.moveTo(side.cej.x, side.cej.y); g.lineTo(pb.x, pb.y); g.stroke();
      g.fillStyle = col; g.fillRect(pb.x - 7 * s, pb.y - 7 * s, 14 * s, 14 * s);
      g.lineWidth = 3 * s; g.strokeRect(pr.x - 7 * s, pr.y - 7 * s, 14 * s, 14 * s);
    }
  }
  // Landmarks: circle = CEJ, triangle = bone level, diamond = root level; dashed ring = unedited AI
  for (const l of r.landmarks) {
    const R = 9 * s; g.fillStyle = KIND_COLOR[l.kind]; g.strokeStyle = "#0b1b33"; g.lineWidth = 2 * s;
    g.beginPath();
    if (l.kind === "cej") g.arc(l.x, l.y, R, 0, Math.PI * 2);
    else if (l.kind === "crest") { g.moveTo(l.x, l.y - R); g.lineTo(l.x + R, l.y + R); g.lineTo(l.x - R, l.y + R); g.closePath(); }
    else { g.moveTo(l.x, l.y - R); g.lineTo(l.x + R, l.y); g.lineTo(l.x, l.y + R); g.lineTo(l.x - R, l.y); g.closePath(); }
    g.fill(); g.stroke();
    if (l.origin === "ai") { g.setLineDash([3 * s, 3 * s]); g.strokeStyle = "#ffffff"; g.beginPath(); g.arc(l.x, l.y, R + 4 * s, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
  }
  g.font = `600 ${22 * s}px sans-serif`; g.fillStyle = "#ffffff";
  for (const t of r.teeth) g.fillText(t.toothId, t.bbox[0] + 6 * s, t.bbox[1] + 26 * s);
  return c.toDataURL("image/jpeg", 0.9);
}






