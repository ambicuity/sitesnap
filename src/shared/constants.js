export const MESSAGE_TYPES = {
  GET_CONTEXT: 'GET_CONTEXT',
  GET_SUGGESTIONS: 'GET_SUGGESTIONS',
  RUN_MACRO: 'RUN_MACRO',
  SETTINGS_UPDATE: 'SETTINGS_UPDATE',
  OPEN_SIDE_PANEL: 'OPEN_SIDE_PANEL',
  START_SCROLL_CAPTURE: 'START_SCROLL_CAPTURE',
  GET_CAPTURE_STATUS: 'GET_CAPTURE_STATUS',
  CAPTURE_ABORT: 'CAPTURE_ABORT',
  OPEN_EDITOR: 'OPEN_EDITOR',
  APPLY_EDITOR_OP: 'APPLY_EDITOR_OP',
  GET_CAPTURE_RESULT: 'GET_CAPTURE_RESULT',
  EXPORT_CAPTURE: 'EXPORT_CAPTURE',
  CAPTURE_PROGRESS: 'CAPTURE_PROGRESS',
  EDITOR_INIT: 'EDITOR_INIT',
  VIEW_SET: 'VIEW_SET',
  TOOL_SET: 'TOOL_SET',
  SELECTION_APPLY: 'SELECTION_APPLY',
  SELECTION_STYLE_SET: 'SELECTION_STYLE_SET',
  ANNOTATION_ADD: 'ANNOTATION_ADD',
  ANNOTATION_UPDATE: 'ANNOTATION_UPDATE',
  STYLE_SET: 'STYLE_SET',
  ADJUST_APPLY: 'ADJUST_APPLY',
  HISTORY_STEP: 'HISTORY_STEP',
  FORM_SCAN: 'FORM_SCAN',
  FORM_SET_VALUE: 'FORM_SET_VALUE',
  INSPECTOR_FETCH: 'INSPECTOR_FETCH',
  EXPORT_SHARE: 'EXPORT_SHARE',
  DOWNLOAD_FILE: 'DOWNLOAD_FILE',
  DELETE_CAPTURE: 'DELETE_CAPTURE'
};

export const STORAGE_KEYS = {
  SESSION_STATE: 'sessionState',
  USER_SETTINGS: 'userSettings',
  HISTORY: 'history',
  CAPTURE_STATE: 'captureState',
  EDITOR_RUNTIME_STATE: 'editorRuntimeState'
};

export const DEFAULT_SETTINGS = {
  persistHistory: false,
  themeMode: 'system',
  ui: {
    density: 'auto',
    scalePercent: 100
  },
  capture: {
    imageFormat: 'png',
    jpegQuality: 0.92,
    pdfPaperSize: 'us-letter-portrait',
    smartPageSplitting: true,
    includeUrlDateOnExport: false
  },
  exportDefaults: {
    format: 'png',
    watermarkEnabled: true
  },
  download: {
    directory: 'sitesnap',
    saveAs: false,
    autoDownload: false
  },
  clipboard: {
    fitToGoogleDocsLimits: true
  }
};

export const MESSAGE_SCHEMA_VERSION = 1;

export const CAPTURE_ENGINE_DEFAULTS = {
  captureIntervalMs: 500,
  adaptiveCaptureInterval: {
    enabled: true,
    startMs: 240,
    floorMs: 180,
    ceilingMs: 600,
    backoffStepMs: 80,
    recoverStepMs: 20,
    recoverEverySuccesses: 2
  },
  settleMs: 20,
  initTimeoutMs: 15000,
  restoreTimeoutMs: 2500
};

export const MACRO_DEFINITIONS = [
  {
    id: 'focus-primary-input',
    title: 'Focus Primary Input',
    description: 'Jump to the most likely search or compose field.'
  },
  {
    id: 'toggle-reader-cleanup',
    title: 'Toggle Reader Cleanup',
    description: 'Reduce visual noise and highlight readable content.'
  },
  {
    id: 'collect-headings',
    title: 'Collect Headings',
    description: 'Extract page headings for quick scanning.'
  }
];




export const EDITOR_TOOL_IDS = [
  'view',
  'selectRect',
  'selectEllipse',
  'lasso',
  'draw',
  'shape',
  'text',
  'note',
  'signature',
  'adjustColor'
];

export const FIT_MODES = ['actual', 'fitWidth', 'fitPage'];
