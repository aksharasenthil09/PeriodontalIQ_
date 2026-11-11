import type { ReactNode } from "react";
import { FileImage } from "lucide-react";

interface RadiographViewerProps {
  imageUrl: string | null;
  caseId: string;
  /**
   * Future annotation layers (tooth masks, CEJ/apex points, bone levels)
   * will be rendered here, absolutely positioned above the image.
   */
  overlay?: ReactNode;
}

export function RadiographViewer({
  imageUrl,
  caseId,
  overlay,
}: RadiographViewerProps) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Radiograph
        </h2>
        <span className="text-xs text-muted-foreground">{caseId}</span>
      </div>

      <div className="mt-4 flex min-h-[420px] items-center justify-center rounded-lg border border-border bg-[hsl(215_35%_10%)] p-6">
        {imageUrl ? (
          <div className="relative inline-block max-h-[560px]">
            <img
              src={imageUrl}
              alt={`Periapical radiograph for case ${caseId}`}
              className="max-h-[560px] w-auto max-w-full object-contain"
            />
            {/* Overlay layer reserved for future annotations */}
            <div className="pointer-events-none absolute inset-0">{overlay}</div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center">
            <FileImage className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              No radiograph available for this case.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
