
import type { LandmarkAssociation, ReviewRoot } from "./liveLandmarkAssociations";

export type LiveLandmark = {
  id: string;
  toothId: string;
  kind: "cej" | "apex" | "crest";
  x: number;
  y: number;
  imageSide?: string;
};

export type EditorSnapshot = {
  corrections: Record<string, LiveLandmark>;
  added: Record<string, LiveLandmark>;
  deleted: string[];
  associations: Record<string, LandmarkAssociation>;
  provisionalRoots: ReviewRoot[];
};

export type EditorState = EditorSnapshot & {
  history: EditorSnapshot[];
};

export type EditorAction =
  | { type: "add"; landmark: LiveLandmark }
  | { type: "move"; landmark: LiveLandmark; checkpoint: boolean }
  | { type: "delete"; id: string }
  | { type: "undo" }
  | { type: "associate"; association: LandmarkAssociation }
  | { type: "confirmAssociation"; association: LandmarkAssociation }
  | { type: "provisionalRoot"; root: ReviewRoot }
  | {
      type: "reset";
      snapshot?: EditorSnapshot;
      corrections?: Record<string, LiveLandmark>;
    }
  | { type: "saved" };

export const emptyEditor = (): EditorState => ({
  corrections: {},
  added: {},
  deleted: [],
  associations: {},
  provisionalRoots: [],
  history: [],
});

export function hasUnsupportedEdits(state: EditorSnapshot) {
  return (
    Object.keys(state.added).length > 0 ||
    state.deleted.length > 0 ||
    Object.keys(state.associations).length > 0 ||
    state.provisionalRoots.length > 0
  );
}

export function canSaveMovements(state: EditorSnapshot) {
  return (
    !hasUnsupportedEdits(state) &&
    Object.keys(state.corrections).length > 0
  );
}

export function editedLandmarks(
  original: LiveLandmark[],
  state: EditorSnapshot
) {
  return [
    ...original
      .filter(point => !state.deleted.includes(point.id))
      .map(point => state.corrections[point.id] ?? point),
    ...Object.values(state.added),
  ].map(point =>
    state.associations[point.id]
      ? {
          ...point,
          toothId: state.associations[point.id].toothId,
        }
      : point
  );
}

export function editorReducer(
  state: EditorState,
  action: EditorAction
): EditorState {

  // Restore a complete saved editor snapshot,
  // while retaining compatibility with movement-only drafts.
  if (action.type === "reset") {
    return action.snapshot
      ? {
          ...emptyEditor(),
          ...action.snapshot,
          history: [],
        }
      : {
          ...emptyEditor(),
          corrections: action.corrections ?? {},
        };
  }

  if (action.type === "saved") {
    return {
      ...state,
      history: [],
    };
  }

  if (action.type === "undo") {
    const last = state.history[state.history.length - 1];

    return last
      ? {
          ...last,
          history: state.history.slice(0, -1),
        }
      : state;
  }

  const snapshot: EditorSnapshot = {
    corrections: state.corrections,
    added: state.added,
    deleted: state.deleted,
    associations: state.associations,
    provisionalRoots: state.provisionalRoots,
  };

  if (
    action.type === "associate" ||
    action.type === "confirmAssociation"
  ) {
    if (state.deleted.includes(action.association.landmarkId)) {
      return state;
    }

    const association =
      action.type === "associate"
        ? {
            ...action.association,
            confirmationStatus: "unreviewed" as const,
          }
        : action.association;

    return {
      ...state,
      associations: {
        ...state.associations,
        [association.landmarkId]: association,
      },
      history: [...state.history, snapshot],
    };
  }

  if (action.type === "provisionalRoot") {
    return {
      ...state,
      provisionalRoots: [
        ...state.provisionalRoots,
        action.root,
      ],
      history: [...state.history, snapshot],
    };
  }

  const history =
    action.type !== "move" || action.checkpoint
      ? [...state.history, snapshot]
      : state.history;

  if (action.type === "add") {
    return {
      ...state,
      added: {
        ...state.added,
        [action.landmark.id]: action.landmark,
      },
      history,
    };
  }

  if (action.type === "move") {
    const previous =
      state.added[action.landmark.id] ??
      state.corrections[action.landmark.id];

    if (
      previous?.x === action.landmark.x &&
      previous?.y === action.landmark.y
    ) {
      return state;
    }

    const key = state.added[action.landmark.id]
      ? "added"
      : "corrections";

    return {
      ...state,
      [key]: {
        ...state[key],
        [action.landmark.id]: action.landmark,
      },
      history,
    };
  }

  if (state.added[action.id]) {
    const added = { ...state.added };
    const associations = { ...state.associations };

    delete added[action.id];
    delete associations[action.id];

    return {
      ...state,
      added,
      associations,
      history,
    };
  }

  if (state.deleted.includes(action.id)) {
    return state;
  }

  return {
    ...state,
    deleted: [...state.deleted, action.id],
    history,
  };
}
