import { MESSAGE_SCHEMA_VERSION, MESSAGE_TYPES } from './constants.js';

export class RuntimeClientError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'RuntimeClientError';
    this.cause = cause;
  }
}

function buildEnvelope(type, payload = {}) {
  return {
    type,
    version: MESSAGE_SCHEMA_VERSION,
    payload
  };
}

function parseEnvelopeResponse(response) {
  if (!response || response.ok !== true) {
    const message =
      response?.error?.message ||
      (typeof response?.error === 'string' ? response.error : '') ||
      'Runtime request failed.';
    throw new RuntimeClientError(message, response?.error);
  }
  return response.data;
}

async function sendMessage(type, payload = {}) {
  try {
    const response = await chrome.runtime.sendMessage(buildEnvelope(type, payload));
    return parseEnvelopeResponse(response);
  } catch (error) {
    throw new RuntimeClientError(error.message || 'Unexpected runtime messaging error.', error);
  }
}

export function isSupportedMessageType(value) {
  return typeof value === 'string' && Object.values(MESSAGE_TYPES).includes(value);
}

export const runtimeClient = {
  getContext(payload = {}) {
    return sendMessage(MESSAGE_TYPES.GET_CONTEXT, payload);
  },
  getSuggestions(payload = {}) {
    return sendMessage(MESSAGE_TYPES.GET_SUGGESTIONS, payload);
  },
  runMacro(payload) {
    return sendMessage(MESSAGE_TYPES.RUN_MACRO, payload);
  },
  updateSettings(payload) {
    return sendMessage(MESSAGE_TYPES.SETTINGS_UPDATE, payload);
  },
  openSidePanel(payload = {}) {
    return sendMessage(MESSAGE_TYPES.OPEN_SIDE_PANEL, payload);
  },
  startScrollCapture(payload = {}) {
    return sendMessage(MESSAGE_TYPES.START_SCROLL_CAPTURE, payload);
  },
  getCaptureStatus(payload = {}) {
    return sendMessage(MESSAGE_TYPES.GET_CAPTURE_STATUS, payload);
  },
  abortCapture(payload = {}) {
    return sendMessage(MESSAGE_TYPES.CAPTURE_ABORT, payload);
  },
  openEditor(payload = {}) {
    return sendMessage(MESSAGE_TYPES.OPEN_EDITOR, payload);
  },
  applyEditorOp(payload = {}) {
    return sendMessage(MESSAGE_TYPES.APPLY_EDITOR_OP, payload);
  },
  getCaptureResult(payload = {}) {
    return sendMessage(MESSAGE_TYPES.GET_CAPTURE_RESULT, payload);
  },
  exportCapture(payload = {}) {
    return sendMessage(MESSAGE_TYPES.EXPORT_CAPTURE, payload);
  },
  editorInit(payload = {}) {
    return sendMessage(MESSAGE_TYPES.EDITOR_INIT, payload);
  },
  setView(payload = {}) {
    return sendMessage(MESSAGE_TYPES.VIEW_SET, payload);
  },
  setTool(payload = {}) {
    return sendMessage(MESSAGE_TYPES.TOOL_SET, payload);
  },
  applySelection(payload = {}) {
    return sendMessage(MESSAGE_TYPES.SELECTION_APPLY, payload);
  },
  setSelectionStyle(payload = {}) {
    return sendMessage(MESSAGE_TYPES.SELECTION_STYLE_SET, payload);
  },
  addAnnotation(payload = {}) {
    return sendMessage(MESSAGE_TYPES.ANNOTATION_ADD, payload);
  },
  updateAnnotation(payload = {}) {
    return sendMessage(MESSAGE_TYPES.ANNOTATION_UPDATE, payload);
  },
  setStyle(payload = {}) {
    return sendMessage(MESSAGE_TYPES.STYLE_SET, payload);
  },
  applyAdjust(payload = {}) {
    return sendMessage(MESSAGE_TYPES.ADJUST_APPLY, payload);
  },
  historyStep(payload = {}) {
    return sendMessage(MESSAGE_TYPES.HISTORY_STEP, payload);
  },
  scanForms(payload = {}) {
    return sendMessage(MESSAGE_TYPES.FORM_SCAN, payload);
  },
  setFormValue(payload = {}) {
    return sendMessage(MESSAGE_TYPES.FORM_SET_VALUE, payload);
  },
  getInspector(payload = {}) {
    return sendMessage(MESSAGE_TYPES.INSPECTOR_FETCH, payload);
  },
  shareExport(payload = {}) {
    return sendMessage(MESSAGE_TYPES.EXPORT_SHARE, payload);
  },
  downloadFile(payload = {}) {
    return sendMessage(MESSAGE_TYPES.DOWNLOAD_FILE, payload);
  },
  deleteCapture(payload = {}) {
    return sendMessage(MESSAGE_TYPES.DELETE_CAPTURE, payload);
  }
};
