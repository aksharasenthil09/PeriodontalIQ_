export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
// Conservative browser memory guards, not claims about Python's processing limits.
export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 32 * 1024 * 1024;
export function imageFileIssue(file: Pick<File, "type" | "size">): string | null {
  if (!["image/png", "image/jpeg"].includes(file.type)) return "Choose an anonymized PNG or JPEG image.";
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) return "Choose an image up to 15 MB.";
  return null;
}
export type QuarterTurn = 0 | 90 | 180 | 270;
/** Clockwise quarter-turn arithmetic; result always 0, 90, 180 or 270. */
export function rotateQuarter(angle: QuarterTurn, direction: "left" | "right"): QuarterTurn {
  return (((angle + (direction === "right" ? 90 : -90)) % 360 + 360) % 360) as QuarterTurn;
}
export function rotationDimensions(width: number, height: number, angle: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) throw new Error("Image dimensions are invalid.");
  if (![0, 90, 180, 270].includes(angle)) throw new Error("Rotation must be 0°, 90°, 180° or 270°.");
  return angle === 90 || angle === 270 ? { width: height, height: width } : { width, height };
}
export function assertSafeDimensions(width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) throw new Error("Image exceeds the browser preparation limit (8,192 pixels per edge or 32 megapixels). No downscaling was applied.");
}
export function drawPreparedImage(canvas: HTMLCanvasElement, source: CanvasImageSource, width: number, height: number, angle: number) {
  const size = rotationDimensions(width, height, angle);
  assertSafeDimensions(size.width, size.height);
  canvas.width = size.width; canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image preparation is not supported by this browser.");
  // Pixel background required by the preparation contract, not a UI color.
  context.fillStyle = "#000000";
  context.fillRect(0, 0, size.width, size.height);
  context.save();
  context.translate(size.width / 2, size.height / 2);
  context.rotate(angle * Math.PI / 180);
  context.drawImage(source, -width / 2, -height / 2, width, height);
  context.restore();
  return size;
}
export async function preparedImageFile(canvas: HTMLCanvasElement): Promise<File> {
  assertSafeDimensions(canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not encode the prepared image.")), "image/png"));
  const file = new File([blob], "prepared-radiograph.png", { type: "image/png" });
  const issue = imageFileIssue(file);
  if (issue) throw new Error(`Prepared image: ${issue} No downscaling was applied.`);
  return file;
}
export class SubmissionGuard {
  private running = false;
  start() { if (this.running) return false; this.running = true; return true; }
  finish() { this.running = false; }
}
export function preparedUploadBody(prepared: File): FormData {
  const issue = imageFileIssue(prepared);
  if (issue) throw new Error(issue);
  const body = new FormData(); body.append("file", prepared); return body;
}