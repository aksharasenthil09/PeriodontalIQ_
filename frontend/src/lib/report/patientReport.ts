/**
 * Patient-record PDF report (proposed contract, not yet confirmed by the Python service).
 * Built in the browser from backend-supplied values only; nothing is uploaded or stored.
 */
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { displayPercent, toothLabel, toothStatusLabel, validDate, type RadiographBoneLoss } from "@/lib/boneLossResults";

export const REPORT_DISCLAIMER = "PeriodontalIQ is a research prototype that has not been clinically validated. Results require review and interpretation by a qualified dental professional.";

export interface PatientReportData {
  contract_version: "proposed_patient_report_v1";
  patient_id: string;
  report_id: string;
  report_version: number;
  /** Same radiograph record used by Bone-Loss Results, so values always agree. */
  radiograph: RadiographBoneLoss;
  analysis_date: string;
  review_date: string | null;
  corrections_summary: string | null;
  /** Same-origin or blob URLs for images supplied by the local service. */
  original_image_url: string | null;
  overlay_image_url: string | null;
}

/** Reasons the PDF cannot be produced; empty means it can. */
export function reportIssues(d: PatientReportData | null, patientId: string): string[] {
  if (!d) return ["Report data is not available from the local AI service."];
  const r = d.radiograph, out: string[] = [];
  if (d.contract_version !== "proposed_patient_report_v1") out.push("Unsupported report format.");
  if (d.patient_id !== patientId || r.patient_id !== patientId) out.push("Report does not belong to this patient.");
  if (!d.report_id || !Number.isInteger(d.report_version) || d.report_version < 1) out.push("Report version is not identifiable.");
  if (r.report_id !== d.report_id || r.report_version !== d.report_version) out.push("Report version does not match the reviewed results.");
  if (r.review_status !== "validated" || !r.review_revision_verified) out.push("Results have not been dentist-reviewed.");
  if (!validDate(r.radiograph_date)) out.push("Radiograph date is missing or invalid.");
  if (!validDate(d.analysis_date.slice(0, 10))) out.push("Analysis date is missing or invalid.");
  if (!d.original_image_url) out.push("Original radiograph image is not available.");
  if (!r.teeth.length) out.push("No analyzed teeth are included.");
  return out;
}

export const reportFileName = (d: PatientReportData) => `PeriodontalIQ_${d.patient_id}_${d.radiograph.case_id}_v${d.report_version}.pdf`;

const safe = (s: string) => s.replace(/[\u2192]/g, "->").replace(/[\u0100-\u2012\u2015-\u2017\u201a-\u201b\u201e-\u2021\u2023-\uffff]/g, "?");

/** Table rows shared by the PDF and tests; missing values stay "Not available". */
export const reportRows = (r: RadiographBoneLoss) =>
  r.teeth.map((t) => [toothLabel(t), t.root_id ?? "-", displayPercent(r, t, "left"), displayPercent(r, t, "right"), toothStatusLabel(r, t)]);

async function imageData(url: string): Promise<{ data: string; w: number; h: number }> {
  const img = new Image(); img.crossOrigin = "anonymous"; img.src = url; await img.decode();
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return { data: c.toDataURL("image/jpeg", 0.92), w: img.naturalWidth, h: img.naturalHeight };
}

export async function buildPatientReportPdf(d: PatientReportData): Promise<Blob> {
  const issues = reportIssues(d, d.patient_id);
  if (issues.length) throw new Error(issues.join(" "));
  const r = d.radiograph;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const PW = 210, PH = 297, M = 16, CW = PW - 2 * M;
  let y = M;
  const ensure = (h: number) => { if (y + h > PH - 18) { doc.addPage(); y = M; } };
  const heading = (t: string) => { ensure(14); y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(15, 37, 71); doc.text(t, M, y); y += 2; doc.setDrawColor(15, 37, 71); doc.line(M, y, PW - M, y); y += 5; };
  const para = (t: string) => { doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(60, 70, 85); for (const l of doc.splitTextToSize(safe(t), CW) as string[]) { ensure(5); doc.text(l, M, y); y += 4.5; } y += 1; };

  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(15, 37, 71); doc.text("PeriodontalIQ", M, y + 4); y += 11;
  doc.setFontSize(12); doc.setFont("helvetica", "normal"); doc.text("Periodontal Bone-Level Assessment Report", M, y); y += 6;

  heading("Case Information");
  autoTable(doc, { startY: y, margin: { left: M, right: M }, theme: "plain", styles: { fontSize: 9.5 }, columnStyles: { 0: { fontStyle: "bold", cellWidth: 45 } },
    body: [["Patient ID", d.patient_id], ["Case ID", r.case_id], ["Radiograph Date", r.radiograph_date], ["Analysis Date", d.analysis_date.slice(0, 10)], ["Report Version", `v${d.report_version} (${d.report_id})`]].map((row) => row.map(safe)) });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

  heading("Radiograph");
  // Both images side by side, capped in height so they never split or strand the heading.
  const imgs = [["Original radiograph", d.original_image_url], ["Reviewed landmark overlay", d.overlay_image_url]] as const;
  const colW = (CW - 6) / 2, maxH = 100;
  const loaded = await Promise.all(imgs.map(([, u]) => (u ? imageData(u) : Promise.resolve(null))));
  const sizes = loaded.map((im) => { if (!im) return null; let w = colW, h = (im.h / im.w) * w; if (h > maxH) { h = maxH; w = (im.w / im.h) * h; } return { w, h }; });
  const rowH = Math.max(12, ...sizes.map((z) => z?.h ?? 0));
  ensure(rowH + 8);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 70, 85);
  imgs.forEach(([label], i) => {
    const x = M + i * (colW + 6), im = loaded[i], z = sizes[i];
    doc.text(label, x, y);
    if (im && z) doc.addImage(im.data, "JPEG", x, y + 2, z.w, z.h); else doc.text("Not available", x, y + 7);
  });
  y += rowH + 8;

  heading("Bone-Loss Results");
  autoTable(doc, { startY: y, margin: { left: M, right: M, top: M, bottom: 18 }, rowPageBreak: "avoid", showHead: "everyPage", styles: { fontSize: 9 }, headStyles: { fillColor: [15, 37, 71] },
    head: [["Tooth Number", "Root", "Image Left Bone Loss (%)", "Image Right Bone Loss (%)", "Review Status"]], body: reportRows(r).map((row) => row.map(safe)) });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  para("Image-left and image-right are shown as captured; they are not assumed to be mesial or distal.");

  ensure(40); heading("Dentist Review");
  para(`Review status: ${r.review_status === "validated" ? "Dentist-reviewed" : "Not reviewed"}`);
  para(`Date of review: ${d.review_date ?? "Not recorded"}`);
  para(`Corrections summary: ${d.corrections_summary ?? "Not available"}`);

  heading("Disclaimer"); para(REPORT_DISCLAIMER);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(110); doc.text(safe(`${d.patient_id} · ${r.case_id} · v${d.report_version}`), M, PH - 8); doc.text(`Page ${i} of ${pages}`, PW - M, PH - 8, { align: "right" }); }
  return doc.output("blob");
}
