import { useEffect, useRef, useState } from "react";
import { RotateCcw, RotateCw, Undo2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assertSafeDimensions, drawPreparedImage, imageFileIssue, preparedImageFile, rotateQuarter, rotationDimensions, SubmissionGuard, type QuarterTurn } from "@/lib/liveImagePreparation";

export function LiveImagePreparation({ busy, disabled, onSubmit, onPreparationChange, initialFile }: { busy: boolean; disabled: boolean; onSubmit: (file: File) => Promise<boolean>; onPreparationChange?: () => void; initialFile?: File | null }) {
  const [source, setSource] = useState<ImageBitmap | null>(null);
  const [angle, setAngle] = useState<QuarterTurn>(0);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const originalRef = useRef<HTMLCanvasElement | null>(null);
  const preparedRef = useRef<HTMLCanvasElement | null>(null);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const generation = useRef(0);
  const guard = useRef(new SubmissionGuard());
  const preparationCallback = useRef(onPreparationChange);
  preparationCallback.current = onPreparationChange;
  const previousPreparation = useRef<{ source: ImageBitmap | null; angle: QuarterTurn }>({ source: null, angle: 0 });
  useEffect(() => {
    if (previousPreparation.current.source !== source || previousPreparation.current.angle !== angle) preparationCallback.current?.();
    previousPreparation.current = { source, angle };
  }, [source, angle]);
  const locked = busy || disabled || loading || submitting;
  useEffect(() => () => { source?.close(); }, [source]);
  useEffect(() => () => { generation.current += 1; }, []);
  useEffect(() => {
    if (!source || !originalRef.current || !preparedRef.current) return;
    try { drawPreparedImage(originalRef.current, source, source.width, source.height, 0); drawPreparedImage(preparedRef.current, source, source.width, source.height, angle); setMessage(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not prepare image."); }
  }, [source, angle]);
  async function choose(file: File) {
    if (locked) return;
    const issue = imageFileIssue(file);
    if (issue) { setMessage(issue); return; }
    const token = ++generation.current;
    setLoading(true); setMessage("");
    try {
      const bitmap = await createImageBitmap(file);
      if (token !== generation.current) { bitmap.close(); return; }
      try { assertSafeDimensions(bitmap.width, bitmap.height); } catch (error) { bitmap.close(); throw error; }
      setSource(bitmap); setAngle(0);
    } catch (error) { if (token === generation.current) setMessage(error instanceof Error && error.message.includes("limit") ? error.message : "This image is unreadable or corrupted. Choose another PNG or JPEG."); }
    finally { if (token === generation.current) setLoading(false); }
  }
  useEffect(() => { if (initialFile) void choose(initialFile); }, [initialFile]); // eslint-disable-line react-hooks/exhaustive-deps
  function cancel() { if (busy || submitting) return; generation.current += 1; setSource(null); setAngle(0); setMessage(""); setLoading(false); }
  async function confirm() {
    if (locked || !source || message || !preparedRef.current || !guard.current.start()) return;
    setSubmitting(true);
    try {
      const file = await preparedImageFile(preparedRef.current);
      if (await onSubmit(file)) { setSource(null); setAngle(0); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Image preparation failed."); }
    finally { guard.current.finish(); setSubmitting(false); }
  }
  let dimensions: { width: number; height: number } | null = null;
  if (source) dimensions = rotationDimensions(source.width, source.height, angle);
  return <section aria-label="Image Preparation" className="space-y-3 border-t pt-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{source ? "Image Preparation" : "Prepare an X-ray for local analysis"}</h2><Button variant="outline" size="sm" disabled={locked} onClick={() => pickerRef.current?.click()}><Upload className="mr-2 h-4 w-4" />{source ? "Choose Different Image" : "Choose Image"}</Button></div>
    <p className="text-xs text-muted-foreground">Research use only · Anonymized PNG or JPEG · Maximum 15 MB. Preparation occurs in your browser; analysis uses the existing local Python service.</p>
    <input ref={pickerRef} type="file" className="hidden" aria-label="Choose anonymized radiograph" accept="image/png,image/jpeg" disabled={locked} onChange={event => { const file = event.target.files?.[0]; if (file) void choose(file); event.target.value = ""; }} />
    {source && <><div className="grid gap-4 md:grid-cols-2"><figure className="min-w-0"><figcaption className="mb-2 text-xs font-medium">Original image · {source.width} × {source.height} px</figcaption><canvas ref={originalRef} aria-label="Original image preview" className="h-auto max-h-[50vh] w-full object-contain" /></figure><figure className="min-w-0"><figcaption className="mb-2 text-xs font-medium">Prepared image · {dimensions?.width} × {dimensions?.height} px</figcaption><canvas ref={preparedRef} aria-label="Prepared image preview" className="h-auto max-h-[50vh] w-full object-contain" /></figure></div>
      <div className="flex flex-wrap items-center gap-3"><Button variant="outline" size="sm" disabled={locked} onClick={() => setAngle(value => rotateQuarter(value, "left"))}><RotateCcw className="mr-2 h-4 w-4" />Rotate Left 90°</Button><Button variant="outline" size="sm" disabled={locked} onClick={() => setAngle(value => rotateQuarter(value, "right"))}><RotateCw className="mr-2 h-4 w-4" />Rotate Right 90°</Button><span className="text-sm tabular-nums text-muted-foreground" aria-live="polite">Rotation: {angle}°</span><Button variant="outline" size="sm" disabled={locked || angle === 0} onClick={() => setAngle(0)}><Undo2 className="mr-2 h-4 w-4" />Reset Rotation</Button></div>
      <div className="flex flex-wrap gap-2"><Button disabled={locked || !!message} onClick={() => void confirm()}>Confirm and Run AI Analysis</Button><Button variant="outline" disabled={busy || submitting} onClick={cancel}><X className="mr-2 h-4 w-4" />Cancel</Button></div></>}
    {loading && <p role="status" className="text-sm">Reading image…</p>}
    {(busy || submitting) && <p role="status" className="text-sm">{busy ? "Local AI analysis requested. Waiting for the Python service…" : "Preparing image…"}</p>}
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
  </section>;
}