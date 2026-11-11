import { useState } from "react";
import { Button } from "@/components/ui/button";

type Side = "image_left" | "image_right";
type Candidate = {
  tooth_id: string;
  root_id: string;
  apex_xy: number[];
  axis_origin_xy: number[];
  axis_direction_xy: number[];
  sides: Partial<Record<Side, { cej_xy: number[]; bone_level_xy: number[] }>>;
};
type Preview = { case_id: string; draft_id: string; draft_sha256: string; candidates: Candidate[]; status: string };
type ToothRecord = { tooth_id: string | number };
type Selection = { mask: boolean; root: boolean; left: boolean; right: boolean };
const initial = (): Selection => ({ mask: false, root: false, left: false, right: false });

/** Explicit, local, research-only approval; nothing is auto-approved. */
export function LiveApprovalPanel({ caseId, draftId, editorDirty, editingDisabled, onApproved }: {
  caseId: string;
  draftId: string | null;
  editorDirty: boolean;
  editingDisabled: boolean;
  onApproved: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [teeth, setTeeth] = useState<ToothRecord[]>([]);
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [reviewerName, setReviewerName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [approved, setApproved] = useState(false);
  const enabled = !!draftId && !editorDirty && !editingDisabled && !busy && !approved;
  const base = `/api/cases/${encodeURIComponent(caseId)}`;

  async function load() {
    if (!enabled || !draftId) return;
    setBusy(true); setMessage(""); setPreview(null); setApproved(false);
    try {
      const [r, p] = await Promise.all([
        fetch(`${base}/review`),
        fetch(`${base}/review-drafts/${encodeURIComponent(draftId)}/approval-candidates`),
      ]);
      if (!r.ok || !p.ok) throw new Error(`Review preparation failed: HTTP ${!r.ok ? r.status : p.status}`);
      const review = await r.json() as { teeth: ToothRecord[] };
      const candidates = await p.json() as Preview;
      if (candidates.case_id !== caseId || candidates.draft_id !== draftId || !Array.isArray(review.teeth) || !Array.isArray(candidates.candidates)) throw new Error("Approval preview identity mismatch");
      setTeeth(review.teeth);
      setPreview(candidates);
      setSelections({});
      setMessage("Review every tooth mask, root and side. Only checked items will be approved. No clinical validation is implied.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not prepare approval"); }
    finally { setBusy(false); }
  }

  function change(key: string, field: keyof Selection, checked: boolean) {
    setSelections(old => {
      const next = { ...(old[key] ?? initial()), [field]: checked };
      if (field === "mask" && !checked) { next.root = false; next.left = false; next.right = false; }
      if (field === "root" && !checked) { next.left = false; next.right = false; }
      return { ...old, [key]: next };
    });
  }

  async function submit() {
    if (!enabled || !preview || !draftId || !reviewerName.trim()) { setMessage("Enter the reviewing dentist's name and save all edits first."); return; }
    if (!window.confirm("Persist these explicit research-review decisions? This does not establish clinical validation or verify credentials.")) return;
    let decisions: { teeth: Array<Record<string, unknown>> };
    try {
    decisions = { teeth: teeth.map(tooth => {
      const id = String(tooth.tooth_id);
      const candidates = preview.candidates.filter(c => c.tooth_id === id);
      const maskApproved = candidates.some(c => selections[`${id}:${c.root_id}`]?.mask);
      const roots = candidates.map(c => {
        const selected = selections[`${id}:${c.root_id}`] ?? initial();
        return { root_id: c.root_id, approve_root: selected.mask && selected.root,
          ...(selected.mask && selected.root ? { apex_xy: c.apex_xy, axis_origin_xy: c.axis_origin_xy, axis_direction_xy: c.axis_direction_xy } : {}) };
      });
      const sides: Record<Side, Record<string, unknown>> = { image_left: { approve_measurement: false }, image_right: { approve_measurement: false } };
      for (const side of ["image_left", "image_right"] as const) {
        const selected = candidates.filter(c => {
          const s = selections[`${id}:${c.root_id}`] ?? initial();
          return s.mask && s.root && s[side === "image_left" ? "left" : "right"] && !!c.sides[side];
        });
        if (selected.length > 1) throw new Error(`Tooth ${id}: multiple roots selected for ${side}`);
        if (selected.length === 1) {
          const c = selected[0];
          sides[side] = { approve_measurement: true, selected_root_id: c.root_id, cej_xy: c.sides[side]!.cej_xy, bone_level_xy: c.sides[side]!.bone_level_xy };
        }
      }
      return { tooth_id: tooth.tooth_id, approve_mask: maskApproved, roots, sides };
    }) };
    } catch (error) { setMessage(error instanceof Error ? error.message : "Invalid approval selections"); return; }
    setBusy(true); setMessage("Validating and persisting research approval locally…");
    try {
      const response = await fetch(`${base}/review-drafts/${encodeURIComponent(draftId)}/approve`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_sha256: preview.draft_sha256, reviewer: { name: reviewerName.trim(), role: "Dentist (self-declared)" }, decisions }),
      });
      if (!response.ok) throw new Error(`Approval rejected (HTTP ${response.status}): ${(await response.text()).slice(0, 350)}`);
      const data = await response.json() as { persisted_approval?: boolean; approval_id?: string; measurement_results?: { measurements_calculated?: number } };
      if (!data.persisted_approval) throw new Error("Backend did not confirm persisted approval");
      setApproved(true);
      onApproved();
      setMessage(`Research approval saved: ${data.approval_id ?? "confirmed"}. Geometry calculations: ${data.measurement_results?.measurements_calculated ?? 0}. Clinical validation NOT ESTABLISHED.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Approval failed"); }
    finally { setBusy(false); }
  }

  return <section className="space-y-2 border-t pt-3" aria-label="Research case approval">
    <p className="text-xs">Research-only dentist review. Credentials are not verified. Save landmark edits before approval.</p>
    <Button className="w-full" size="sm" disabled={!enabled} onClick={() => void load()}>{busy ? "Working…" : "Prepare Dentist Approval"}</Button>
    {preview && enabled && <div className="space-y-3">
      <label className="block text-xs">Reviewing dentist name
        <input className="w-full rounded border p-2 text-foreground bg-background" value={reviewerName} onChange={e => setReviewerName(e.target.value)} />
      </label>
      {teeth.map(tooth => {
        const id = String(tooth.tooth_id);
        const options = preview.candidates.filter(c => c.tooth_id === id);
        return <div key={id} className="rounded border p-2 text-xs space-y-2">
          <strong>Tooth {id}</strong>
          {!options.length && <p>No uniquely confirmed root geometry; measurements withheld.</p>}
          {options.map(c => {
            const key = `${id}:${c.root_id}`;
            const selected = selections[key] ?? initial();
            return <div key={key} className="space-y-1 pl-2">
              <p>Root {c.root_id} — provisional geometry, verify visually</p>
              <label className="block"><input type="checkbox" checked={selected.mask} onChange={e => change(key, "mask", e.target.checked)} /> Approve tooth mask</label>
              <label className="block"><input type="checkbox" checked={selected.root} disabled={!selected.mask} onChange={e => change(key, "root", e.target.checked)} /> Approve root and apex</label>
              {(["image_left", "image_right"] as const).map(side => <label className="block" key={side}>
                <input type="checkbox" disabled={!selected.root || !c.sides[side]} checked={selected[side === "image_left" ? "left" : "right"]} onChange={e => change(key, side === "image_left" ? "left" : "right", e.target.checked)} /> Approve {side.replace("image_", "")} CEJ/bone-level measurement
              </label>)}
            </div>;
          })}
        </div>;
      })}
      <Button className="w-full" disabled={busy || !reviewerName.trim()} onClick={() => void submit()}>Approve Reviewed Geometry &amp; Save</Button>
    </div>}
    {message && <p role="status" className="text-xs break-words">{message}</p>}
  </section>;
}
