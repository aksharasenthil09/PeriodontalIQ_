/** Client-side PDF report (jsPDF). Nothing is uploaded or stored remotely. */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import type { DemoResults } from "@/data/demoResults";
import { METHODOLOGY, REPORT_DISCLAIMER, type ReportSummary } from "@/data/reportSummary";
import { annotatedJpeg, originalJpeg } from "./annotatedImage";

export interface ReportInput {
  caseId: string;
  reviewer: string;
  comment: string;
  imageReviewedAt: string | null;
  results: DemoResults;
  summary: ReportSummary;
}

const NAVY: [number, number, number] = [15, 37, 71];
const GREY: [number, number, number] = [90, 100, 115];
/** Standard PDF fonts cover Latin-1 only; replace anything else so text never renders as garbage. */
const safe = (s: string) => s.replace(/[\u2192]/g, "->").replace(/[\u0100-\u2012\u2015-\u2017\u201a-\u201b\u201e-\u2021\u2023-\uffff]/g, "?");
const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function reportReference(caseId: string, key: string, at: Date) {
  return `RPT-${caseId}-${key.toUpperCase()}-${at.getTime().toString(36).toUpperCase()}`;
}

export async function buildReportPdf(input: ReportInput): Promise<{ blob: Blob; reference: string; approved: boolean; annotationOk: boolean }> {
  const { summary: S, results: r } = input;
  const now = new Date();
  const reference = reportReference(input.caseId, r.caseKey, now);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const PW = 210, PH = 297, M = 16, CW = PW - 2 * M;
  let y = M;
  const ensure = (h: number) => { if (y + h > PH - 18) { doc.addPage(); y = M; } };
  const heading = (t: string) => { ensure(14); y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(safe(t), M, y); y += 2; doc.setDrawColor(...NAVY); doc.setLineWidth(0.3); doc.line(M, y, PW - M, y); y += 5; };
  const para = (t: string, size = 9.5, color = GREY, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color);
    for (const line of doc.splitTextToSize(safe(t), CW) as string[]) { ensure(size * 0.45); doc.text(line, M, y); y += size * 0.45; }
    y += 1.5;
  };

  // Header
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(...NAVY);
  doc.text("PeriodontalIQ — Quantitative Periodontal Bone-Level Assessment", M, y); y += 6;
  doc.setFontSize(10); doc.setTextColor(180, 83, 9); doc.text("Research Prototype", M, y); y += 5;
  const status = S.approved ? "Dentist Approved" : "Draft — Not Fully Reviewed";
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, theme: "plain", styles: { fontSize: 9, cellPadding: 1.2, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 45, textColor: NAVY } },
    body: [
      ["Case ID", input.caseId],
      ["Demonstration X-ray", safe(S.caseLabel)],
      ["Landmark source", S.landmarkSource],
      ["Assessment date and time", fmtDate(now.toISOString()) + " (report generated)"],
      ["Reviewer name", safe(input.reviewer.trim()) || "Not entered"],
      ["Report status", status],
      ["Report reference", reference + " (generated locally)"],
    ],
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
  if (!S.approved) { doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(185, 28, 28); doc.text("DRAFT — NOT FULLY REVIEWED", M, y + 2); y += 7; }
  // Disclaimer box
  doc.setFont("helvetica", "bold"); doc.setFontSize(9);
  const dl = doc.splitTextToSize(REPORT_DISCLAIMER, CW - 6) as string[];
  const dh = dl.length * 4.2 + 5;
  doc.setFillColor(254, 243, 199); doc.setDrawColor(217, 119, 6); doc.roundedRect(M, y, CW, dh, 1.5, 1.5, "FD");
  doc.setTextColor(120, 53, 15); doc.text(dl, M + 3, y + 5); y += dh + 3;

  // Images
  const ratio = r.imageHeight / r.imageWidth;
  const place = (data: string, title: string) => {
    let w = CW, h = w * ratio; const maxH = 150;
    if (h > maxH) { h = maxH; w = h / ratio; }
    ensure(h + 10); heading(title); doc.addImage(data, "JPEG", M + (CW - w) / 2, y, w, h); y += h + 3;
  };
  place(await originalJpeg(r), "Radiograph (original, selected demonstration X-ray)");
  let annotationOk = true;
  try { place(await annotatedJpeg(r, S.measurements), "Annotated radiograph"); }
  catch { annotationOk = false; heading("Annotated radiograph"); para("Annotation overlay unavailable — the annotated image could not be generated reliably. Only the original X-ray is shown above.", 10, [185, 28, 28], true); }
  if (annotationOk) {
    para("Legend: shaded area = approved tooth segmentation · circle (pink) = CEJ · triangle (green) = bone level · diamond (yellow) = root level · dashed white ring = unedited AI suggestion · white dashed line = dentist-confirmed tooth axis · solid blue/orange line = projected mesial/distal CEJ-to-bone distance · dotted line = projected CEJ-to-root distance · filled square = projected bone level · open square = projected root level. Geometry is drawn only for confirmed axes; overlays use original image pixel coordinates.", 8);
  }

  // Results table
  heading("Tooth-level results");
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, headStyles: { fillColor: NAVY, fontSize: 8 }, styles: { fontSize: 7.5, cellPadding: 1.5, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 11 }, 1: { cellWidth: 33 }, 2: { cellWidth: 33 }, 3: { cellWidth: 32 }, 4: { cellWidth: 23 }, 5: { cellWidth: 23 }, 6: { cellWidth: 23 } },
    head: [["Tooth", "Mesial bone loss", "Distal bone loss", "Root level used", "Segmentation", "Landmarks + axis", "Measurement"]],
    body: S.rows.map((t) => [
      t.toothId, safe(t.mesial.text), safe(t.distal.text), safe(`Mesial: ${t.mesial.root}\nDistal: ${t.distal.root}`),
      t.segmentation, t.landmarksAxis.split(", ").join("\n"), t.measurement,
    ]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
  ensure(12); doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(...NAVY); doc.text("Warnings and reasons for unavailable measurements", M, y + 2); y += 4;
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, headStyles: { fillColor: NAVY, fontSize: 8 }, styles: { fontSize: 7.5, cellPadding: 1.5, overflow: "linebreak" },
    columnStyles: { 0: { cellWidth: 11 } },
    head: [["Tooth", "Details"]],
    body: S.rows.map((t) => [t.toothId, safe([t.mesial.note && `Mesial: ${t.mesial.note}`, t.distal.note && `Distal: ${t.distal.note}`, ...t.warnings].filter(Boolean).join("\n") || "None")]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
  para("Percentages use two decimal places. Missing measurements are never shown as 0%. Pixel distances are not converted to millimetres. No disease severity or diagnosis is assigned.", 8);

  // Methodology
  heading("Measurement methodology");
  para(METHODOLOGY);
  para("Bone loss (%) = 100 × projected CEJ-to-bone-level distance / projected CEJ-to-root-level distance.", 10, NAVY, true);
  para("Distances are projected onto the dentist-confirmed longitudinal tooth axis (initially estimated by principal component analysis of the Model 1 mask). Each valid root-level candidate is evaluated separately; for multi-rooted teeth the highest valid root-specific ratio is used and the selected candidate is identified in the table. Model 3 keypoint 2 is not used as a root-level candidate. This is a research-inspired implementation and does not claim to exactly reproduce the original research pipeline.");

  // Human-in-the-loop
  heading("Human-in-the-loop review");
  autoTable(doc, {
    startY: y, margin: { left: M, right: M }, headStyles: { fillColor: NAVY, fontSize: 8 }, styles: { fontSize: 7.5, cellPadding: 1.5 },
    head: [["Tooth", "AI (unedited)", "AI moved", "Manually added", "AI deleted", "By landmark type", "Measurement approved at"]],
    body: S.rows.map((t) => [t.toothId, t.history.ai, t.history.moved, t.history.manual, t.history.deleted, t.history.byKind, t.measurementApprovedAt ? fmtDate(t.measurementApprovedAt) : "—"]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 3;
  para(`Image quality review approved: ${input.imageReviewedAt ? fmtDate(input.imageReviewedAt) : "time not recorded"}. The app records the current origin of each landmark (AI, moved by reviewer, manually added) and the number of AI points no longer present; it does not keep a timestamped edit history, so none is shown.`, 8);

  heading("Reviewer comments (reviewer-provided text, not an AI finding)");
  para(input.comment.trim() || "No reviewer comment entered.", 9.5, [30, 41, 59]);
  para("Entering a reviewer name does not constitute a digital signature or professional certification.", 8);

  // Footer on every page
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...GREY);
    doc.text(`${reference} · ${status} · Generated ${fmtDate(now.toISOString())}`, M, PH - 8);
    doc.text(`Page ${i} of ${n}`, PW - M, PH - 8, { align: "right" });
  }
  return { blob: doc.output("blob"), reference, approved: S.approved, annotationOk };
}
