const INITIAL_EDITOR_STATE = {
  crop: null,
  annotations: [],
  history: [],
  redoStack: [],
  watermarkEnabled: true
};

function toSnapshot(state) {
  return {
    crop: state.crop,
    annotations: [...state.annotations],
    watermarkEnabled: Boolean(state.watermarkEnabled)
  };
}

function pushHistory(state) {
  return [...state.history, toSnapshot(state)].slice(-80);
}

export function createInitialEditorState(overrides = {}) {
  return {
    ...INITIAL_EDITOR_STATE,
    ...overrides,
    annotations: Array.isArray(overrides.annotations) ? overrides.annotations : [],
    history: Array.isArray(overrides.history) ? overrides.history : [],
    redoStack: Array.isArray(overrides.redoStack) ? overrides.redoStack : []
  };
}

export function applyEditorOperation(currentState, operation) {
  const state = createInitialEditorState(currentState);
  const op = operation || {};
  const payload = op.payload || {};

  switch (op.type) {
    case 'crop':
      return { ...state, crop: payload, history: pushHistory(state), redoStack: [] };
    case 'blur':
    case 'highlight':
    case 'text':
      return {
        ...state,
        annotations: [...state.annotations, { type: op.type, payload }],
        history: pushHistory(state),
        redoStack: []
      };
    case 'watermark':
      return {
        ...state,
        watermarkEnabled: Boolean(payload.enabled),
        history: pushHistory(state),
        redoStack: []
      };
    case 'clear': {
      if (!state.crop && !state.annotations.length) {
        return state;
      }
      return { ...state, crop: null, annotations: [], history: pushHistory(state), redoStack: [] };
    }
    case 'undo': {
      if (!state.history.length) {
        return state;
      }
      const previous = state.history[state.history.length - 1];
      return {
        ...state,
        crop: previous.crop ?? null,
        annotations: Array.isArray(previous.annotations) ? previous.annotations : [],
        watermarkEnabled: previous.watermarkEnabled !== false,
        history: state.history.slice(0, -1),
        redoStack: [...state.redoStack, toSnapshot(state)].slice(-80)
      };
    }
    case 'redo': {
      if (!state.redoStack.length) {
        return state;
      }
      const redoItem = state.redoStack[state.redoStack.length - 1];
      return {
        ...state,
        crop: redoItem.crop ?? null,
        annotations: Array.isArray(redoItem.annotations) ? redoItem.annotations : [],
        watermarkEnabled: redoItem.watermarkEnabled !== false,
        history: pushHistory(state),
        redoStack: state.redoStack.slice(0, -1)
      };
    }
    default:
      return state;
  }
}
