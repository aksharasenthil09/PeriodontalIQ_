import type { LiveLandmark } from "./liveLandmarkEditor";

export type PointXY = [number, number];

export interface ProposedRootAxis {
  toothId: string;
  cejLandmarkIds: [string, string];
  apexLandmarkId: string;
  axisOriginXY: PointXY;
  axisDirectionXY: PointXY;
  apexXY: PointXY;
  status: "PROVISIONAL_REQUIRES_DENTIST_REVIEW";
}

export function proposeRootAxis(
  toothId: string,
  cejLeft: LiveLandmark,
  cejRight: LiveLandmark,
  apex: LiveLandmark
): ProposedRootAxis | null {
  if (
    !toothId ||
    cejLeft.kind !== "cej" ||
    cejRight.kind !== "cej" ||
    apex.kind !== "apex" ||
    [cejLeft, cejRight, apex].some(
      p => p.toothId !== toothId ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    ) ||
    new Set([cejLeft.id, cejRight.id, apex.id]).size !== 3 ||
    cejLeft.imageSide !== "image_left" ||
    cejRight.imageSide !== "image_right"
  ) {
    return null;
  }

  const midpointX = (cejLeft.x + cejRight.x) / 2;
  const midpointY = (cejLeft.y + cejRight.y) / 2;

  const dx = apex.x - midpointX;
  const dy = apex.y - midpointY;
  const length = Math.hypot(dx, dy);

  if (!Number.isFinite(length) || length <= 1e-6) {
    return null;
  }

  return {
    toothId,
    cejLandmarkIds: [cejLeft.id, cejRight.id],
    apexLandmarkId: apex.id,
    axisOriginXY: [midpointX, midpointY],
    axisDirectionXY: [dx / length, dy / length],
    apexXY: [apex.x, apex.y],
    status: "PROVISIONAL_REQUIRES_DENTIST_REVIEW",
  };
}

import type { LandmarkAssociation } from "./liveLandmarkAssociations";

export function proposeAxisFromConfirmedAssociations(
  toothId: string,
  rootId: string | number,
  landmarks: LiveLandmark[],
  associations: Record<string, LandmarkAssociation>
): ProposedRootAxis | null {
  const candidates = landmarks.filter(point => {
    const association = associations[point.id];
    return (
      point.toothId === toothId &&
      association?.toothId === toothId &&
      association.rootId === rootId &&
      association.confirmationStatus === "association_confirmed"
    );
  });

  const left = candidates.filter(point =>
    point.kind === "cej" &&
    associations[point.id].imageSide === "image_left"
  );

  const right = candidates.filter(point =>
    point.kind === "cej" &&
    associations[point.id].imageSide === "image_right"
  );

  const apex = candidates.filter(point => point.kind === "apex");

  if (left.length !== 1 || right.length !== 1 || apex.length !== 1) {
    return null;
  }

  return proposeRootAxis(
    toothId,
    { ...left[0], imageSide: "image_left" },
    { ...right[0], imageSide: "image_right" },
    apex[0]
  );
}
