import { EDITOR_TOOL_IDS, FIT_MODES } from './constants.js';

function toObject(value) {
  return value && typeof value === 'object' ? value : {};
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function createEditorDocument(input = {}) {
  const src = toObject(input);
  const type = src.type === 'pdf' ? 'pdf' : 'image';
  return {
    id: String(src.id || `doc-${Date.now()}`),
    type,
    source: String(src.source || ''),
    width: Number(src.width || 0),
    height: Number(src.height || 0),
    dpi: src.dpi == null ? undefined : Number(src.dpi),
    pageCount: src.pageCount == null ? undefined : Number(src.pageCount),
    activePage: Math.max(1, Number(src.activePage || 1))
  };
}

export function createEditorViewport(input = {}) {
  const src = toObject(input);
  const fitMode = FIT_MODES.includes(src.fitMode) ? src.fitMode : 'fitWidth';
  return {
    zoom: Math.max(0.1, Number(src.zoom || 1)),
    rotationDeg: Number(src.rotationDeg || 0),
    fitMode,
    panX: Number(src.panX || 0),
    panY: Number(src.panY || 0)
  };
}

export function normalizeEditorTool(tool) {
  return EDITOR_TOOL_IDS.includes(tool) ? tool : 'view';
}

export function createEditorStyle(input = {}) {
  const src = toObject(input);
  return {
    strokeColor: String(src.strokeColor || '#FFFFFF'),
    strokeWidth: Math.max(0.5, Number(src.strokeWidth || 1)),
    strokePattern: ['solid', 'dashed'].includes(src.strokePattern) ? src.strokePattern : 'solid',
    fillColor: String(src.fillColor || 'rgba(255,255,255,0.08)'),
    fontFamily: String(src.fontFamily || 'Inter, Geist, system-ui, sans-serif'),
    fontSize: Math.max(10, Number(src.fontSize || 14)),
    textAlign: ['left', 'center', 'right'].includes(src.textAlign) ? src.textAlign : 'left'
  };
}

export function createSelectionStyle(input = {}) {
  const src = toObject(input);
  return {
    strokeColor: String(src.strokeColor || '#1A9FFF'),
    strokeOpacity: clampNumber(src.strokeOpacity, 0, 1, 0.85),
    strokeWidth: clampNumber(src.strokeWidth, 0.5, 24, 1.5),
    strokeDash: ['solid', 'dashed', 'dotted'].includes(src.strokeDash) ? src.strokeDash : 'dashed',
    fillColor: String(src.fillColor || '#50B4FF'),
    fillOpacity: clampNumber(src.fillOpacity, 0, 1, 0.5),
    lassoSmoothing: clampNumber(src.lassoSmoothing, 0, 1, 0),
    includeInExport: src.includeInExport !== false
  };
}

export function createEditorRuntimeState(input = {}) {
  const src = toObject(input);
  const renderMeta = toObject(src.renderMeta);
  return {
    document: createEditorDocument(src.document),
    viewport: createEditorViewport(src.viewport),
    tool: normalizeEditorTool(src.tool),
    style: createEditorStyle(src.style),
    selectionStyle: createSelectionStyle(src.selectionStyle),
    selections: Array.isArray(src.selections) ? src.selections : [],
    annotations: Array.isArray(src.annotations) ? src.annotations : [],
    adjustments: toObject(src.adjustments),
    forms: Array.isArray(src.forms) ? src.forms : [],
    selectionMask: toObject(src.selectionMask),
    activeLayer: ['base', 'selection', 'annotation'].includes(src.activeLayer) ? src.activeLayer : 'annotation',
    renderMeta: {
      lastOpId: typeof renderMeta.lastOpId === 'string' ? renderMeta.lastOpId : '',
      processedOps: Array.isArray(renderMeta.processedOps) ? renderMeta.processedOps.slice(-60) : []
    },
    history: Array.isArray(src.history) ? src.history : [],
    redoStack: Array.isArray(src.redoStack) ? src.redoStack : [],
    updatedAt: Number(src.updatedAt || Date.now())
  };
}
