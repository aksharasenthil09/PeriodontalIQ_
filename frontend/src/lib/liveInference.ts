import { inferenceCaseId } from "@/lib/liveCaseNavigation";
import { preparedUploadBody } from "@/lib/liveImagePreparation";

export type LivePatientSubmission = {
  patientMode: "new" | "existing";
  radiographDate: string;
  patientId?: string;
};

export type LiveInferenceResult = {
  caseId: string;
  patientId: string;
  radiographDate: string;
};

/** Submit an anonymized radiograph with patient association to local FastAPI. */
export async function requestLiveInference(
  file: File,
  signal: AbortSignal,
  previousCaseId: string,
  patient: LivePatientSubmission
): Promise<LiveInferenceResult> {
  const body = preparedUploadBody(file);

  body.append("patient_mode", patient.patientMode);
  body.append("radiograph_date", patient.radiographDate);

  if (patient.patientMode === "existing") {
    if (!patient.patientId?.trim()) {
      throw new Error("An existing Patient ID is required.");
    }
    body.append("patient_id", patient.patientId.trim());
  }

  const response = await fetch("/api/frontend/infer-upload", {
    signal,
    method: "POST",
    body
  });

  if (!response.ok) {
    let detail = `Inference request failed (HTTP ${response.status})`;
    try {
      const error = await response.json();
      if (typeof error.detail === "string") detail = error.detail;
    } catch {
      // Preserve HTTP status when the server does not return JSON.
    }
    throw new Error(detail);
  }

  const result = await response.json();
  const caseId = inferenceCaseId(result, previousCaseId);

  if (
    typeof result.patientId !== "string" ||
    !/^P-\d{6,}$/.test(result.patientId)
  ) {
    throw new Error("Backend did not return a valid Patient ID.");
  }

  return {
    caseId,
    patientId: result.patientId,
    radiographDate: result.radiographDate
  };
}
