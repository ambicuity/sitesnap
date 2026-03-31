import {
  createEditorRuntimeState,
  createEditorViewport,
  createEditorStyle,
  createSelectionStyle,
  normalizeEditorTool
} from './editor-contracts.js';

function mergeViewport(state, patch) {
  return createEditorViewport({ ...state.viewport, ...patch });
}

function mergeStyle(state, patch) {
  return createEditorStyle({ ...state.style, ...patch });
}

function mergeSelectionStyle(state, patch) {
  return createSelectionStyle({ ...state.selectionStyle, ...patch });
}

function withUpdated(state, patch) {
  return {
    ...state,
    ...patch,
    updatedAt: Date.now()
  };
}

function snapshotForHistory(state) {
  return {
    viewport: state.viewport,
    tool: state.tool,
    style: state.style,
    selectionStyle: state.selectionStyle,
    selections: state.selections,
    annotations: state.annotations,
    adjustments: state.adjustments,
    forms: state.forms,
    selectionMask: state.selectionMask,
    activeLayer: state.activeLayer
  };
}

function applySnapshot(state, snapshot) {
  return withUpdated(state, {
    viewport: snapshot.viewport,
    tool: snapshot.tool,
    style: snapshot.style,
    selectionStyle: snapshot.selectionStyle || state.selectionStyle,
    selections: snapshot.selections,
    annotations: snapshot.annotations,
    adjustments: snapshot.adjustments,
    forms: snapshot.forms,
    selectionMask: snapshot.selectionMask || {},
    activeLayer: snapshot.activeLayer || 'annotation'
  });
}

function withHistory(state, mutator) {
  const previousSnapshot = snapshotForHistory(state);
  const nextState = mutator(state);
  const changed = JSON.stringify(previousSnapshot) !== JSON.stringify(snapshotForHistory(nextState));
  if (!changed) {
    return nextState;
  }
  return {
    ...nextState,
    history: [...state.history, previousSnapshot].slice(-80),
    redoStack: []
  };
}

function markOpProcessed(state, opId) {
  if (!opId) {
    return state;
  }
  const processedOps = [...state.renderMeta.processedOps, opId].slice(-60);
  return {
    ...state,
    renderMeta: {
      ...state.renderMeta,
      lastOpId: opId,
      processedOps
    }
  };
}

function isDuplicateOp(state, opId) {
  if (!opId) {
    return false;
  }
  return state.renderMeta.processedOps.includes(opId);
}

export function editorReducer(state, action) {
  const safeState = createEditorRuntimeState(state);
  const payload = action?.payload || {};
  if (isDuplicateOp(safeState, payload.opId)) {
    return safeState;
  }
  const finalize = (next) => markOpProcessed(next, payload.opId);

  switch (action?.type) {
    case 'EDITOR_INIT':
      return finalize(createEditorRuntimeState(payload.state || {}));
    case 'VIEW_SET':
      return finalize(
        withHistory(safeState, (current) => withUpdated(current, { viewport: mergeViewport(current, payload.patch || payload) }))
      );
    case 'TOOL_SET':
      return finalize(withHistory(safeState, (current) => withUpdated(current, { tool: normalizeEditorTool(payload.tool) })));
    case 'SELECTION_APPLY':
      return finalize(
        withHistory(safeState, (current) =>
          withUpdated(current, {
            selections: Array.isArray(payload.selections) ? payload.selections : current.selections,
            selectionMask: payload.maskRef
              ? {
                  mode: payload.mode || 'replace',
                  maskRef: payload.maskRef,
                  featherPx: Number(payload.featherPx || 0),
                  updatedAt: Date.now()
                }
              : current.selectionMask
          })
        )
      );
    case 'SELECTION_STYLE_SET':
      return finalize(
        withHistory(safeState, (current) =>
          withUpdated(current, { selectionStyle: mergeSelectionStyle(current, payload) })
        )
      );
    case 'ANNOTATION_ADD': {
      const annotation = payload.annotation;
      if (!annotation) return finalize(safeState);
      return finalize(
        withHistory(safeState, (current) => ({
          ...withUpdated(current, { annotations: [...current.annotations, annotation] }),
          activeLayer: annotation.layer || 'annotation'
        }))
      );
    }
    case 'ANNOTATION_UPDATE': {
      const id = payload.id || payload.entityId;
      if (!id) return finalize(safeState);
      return finalize(
        withHistory(safeState, (current) => {
          const annotations = current.annotations.map((item) =>
            item?.id === id || item?.entityId === id ? { ...item, ...(payload.patch || {}) } : item
          );
          return withUpdated(current, { annotations });
        })
      );
    }
    case 'ADJUST_APPLY':
      return finalize(
        withHistory(safeState, (current) =>
          withUpdated(current, {
            adjustments: {
              ...current.adjustments,
              ...(payload.adjustments || {}),
              previewOnly: Boolean(payload.previewOnly),
              commit: Boolean(payload.commit)
            }
          })
        )
      );
    case 'STYLE_SET':
      return finalize(withHistory(safeState, (current) => withUpdated(current, { style: mergeStyle(current, payload) })));
    case 'HISTORY_STEP': {
      const direction = payload.direction === 'redo' ? 'redo' : 'undo';
      if (direction === 'undo') {
        const previous = safeState.history[safeState.history.length - 1];
        if (!previous) return finalize(safeState);
        const next = applySnapshot(
          {
            ...safeState,
            history: safeState.history.slice(0, -1),
            redoStack: [...safeState.redoStack, snapshotForHistory(safeState)].slice(-80)
          },
          previous
        );
        return finalize(next);
      }
      const nextSnapshot = safeState.redoStack[safeState.redoStack.length - 1];
      if (!nextSnapshot) return finalize(safeState);
      const next = applySnapshot(
        {
          ...safeState,
          history: [...safeState.history, snapshotForHistory(safeState)].slice(-80),
          redoStack: safeState.redoStack.slice(0, -1)
        },
        nextSnapshot
      );
      return finalize(next);
    }
    case 'FORM_SCAN':
      return finalize(
        withHistory(safeState, (current) => withUpdated(current, { forms: Array.isArray(payload.forms) ? payload.forms : current.forms }))
      );
    case 'FORM_SET_VALUE': {
      const id = payload.id;
      if (!id) return finalize(safeState);
      return finalize(
        withHistory(safeState, (current) => {
          const forms = current.forms.map((field) => (field?.id === id ? { ...field, value: payload.value } : field));
          return withUpdated(current, { forms });
        })
      );
    }
    default:
      return finalize(safeState);
  }
}
