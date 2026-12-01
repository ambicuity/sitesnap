import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { MESSAGE_TYPES, STORAGE_KEYS } from '../shared/constants.js';
import BrandMark from '../shared/BrandMark.jsx';
import { BRAND_NAME, BRAND_SUPPORT_URL } from '../shared/brand.js';
import { createEditorRuntimeState } from '../shared/editor-contracts.js';
import { composeCaptureToCanvas } from '../shared/capture-compositor.js';
import { downloadBlobViaBackground } from '../shared/downloads.js';
import { runtimeClient } from '../shared/runtime.js';
import { IconGlyph } from '../shared/ui-icons.jsx';
import { clampJpegQuality, getCanvasExportOptions, normalizeExportFormat } from '../shared/export-formats.js';
import { resolvePdfPaper } from '../shared/pdf-paper.js';
import { getUserSettings } from '../shared/settings.js';
import {
  cycleThemeMode,
  getStoredThemeMode,
  getThemeCycleA11y,
  getThemeModeIcon,
  persistThemeMode,
  subscribeThemeMode
} from '../shared/theme.js';
import { openSettingsPage } from '../shared/navigation.js';

import {
  anchorToCanvasPoint,
  clampPoint,
  detectBrowserName,
  formatCaptureMetadata,
  isMeaningfulText
} from './capture-info.js';
import {
  applyColorAdjustments,
  featherMask,
  maskFromEllipse,
  maskFromPolygon,
  maskFromRect
} from './image-engine.js';
import {
  computeOverlayDriftMetrics,
  normalizeSelectionPoint,
  normalizeSelectionPolygon,
  normalizeSelectionRect
} from './selection-geometry.js';
import {
  applyViewportRotation,
  baseToViewportPoint,
  getViewportSize,
  normalizeRightAngle,
  viewportToBasePoint
} from './viewport-rotation.js';
import { computeFitWidthZoom } from './viewport-fit.js';
import {
  buildCaptureInfoAnnotation,
  resolveInkColor
} from './annotation-style.js';
import {
  blendSelectionMaskIntoImageData,
  colorWithOpacity,
  selectionDashArray,
  selectionMaskPixel,
  smoothLassoPoints
} from './selection-style.js';

/* ─── Tool definitions ───────────────────────────────────────────────────── */
export const TOOLBAR_TOOLS = [
  { id: 'view', label: 'Pan / View', icon: 'hand-stop' },
  { id: 'selectRect', label: 'Rect Select', icon: 'select' },
  { id: 'selectEllipse', label: 'Ellipse Select', icon: 'circle' },
  { id: 'lasso', label: 'Lasso', icon: 'lasso' },
  { id: 'draw', label: 'Draw', icon: 'edit' },
  { id: 'shape', label: 'Shape', icon: 'shape' },
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'note', label: 'Note', icon: 'note' },
  { id: 'signature', label: 'Sign', icon: 'signature' },
  { id: 'adjustColor', label: 'Color Adjust', icon: 'adjustments' }
];

const SHAPE_TYPES = ['rect', 'ellipse', 'line', 'arrow'];

const CAPTURE_INFO_POSITIONS = ['top', 'bottom', 'left', 'right', 'center'];

/* ─── Small utilities ────────────────────────────────────────────────────── */
function opId() {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toDisplayPercent(zoom) {
  return `${Math.round((zoom || 1) * 100)}%`;
}

/* ─── Fallback image ─────────────────────────────────────────────────────── */
function buildFallbackImageData(width = 900, height = 540) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const cell = (Math.floor(x / 24) + Math.floor(y / 24)) % 2;
      const shade = 18 + (cell ? 20 : 0) + Math.floor((x / width) * 20);
      data[i] = shade; data[i + 1] = shade; data[i + 2] = shade + 8; data[i + 3] = 255;
    }
  }
  if (typeof ImageData !== 'undefined') return new ImageData(data, width, height);
  return { data, width, height };
}

/* ─── Canvas drawing helpers ─────────────────────────────────────────────── */
function drawTextAnnotation(ctx, annotation, style) {
  const text = String(annotation.text || '');
  if (!text) return;
  const fontSize = annotation.fontSize || style.fontSize || 14;
  const lineHeight = annotation.lineHeight || Math.round(fontSize * 1.3);
  const x = Number(annotation.x || 10);
  const y = Number(annotation.y || 24);
  const align = ['left', 'center', 'right'].includes(annotation.textAlign)
    ? annotation.textAlign : (style.textAlign || 'left');
  const lines = text.split('\n');
  ctx.font = `${fontSize}px ${annotation.fontFamily || style.fontFamily || 'Inter, system-ui, sans-serif'}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';

  // Note annotations get a sticky-note background
  if (annotation.isNote) {
    const maxWidth = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
    const padX = 10, padY = 8;
    const noteW = maxWidth + padX * 2;
    const noteH = lines.length * lineHeight + padY * 2;
    // Drop shadow
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#FFE066';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - padX, y - padY, noteW, noteH, 4) : ctx.rect(x - padX, y - padY, noteW, noteH);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    // Fold corner
    const foldSize = 10;
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.moveTo(x - padX + noteW - foldSize, y - padY);
    ctx.lineTo(x - padX + noteW, y - padY + foldSize);
    ctx.lineTo(x - padX + noteW - foldSize, y - padY + foldSize);
    ctx.closePath();
    ctx.fill();
    // Text color for note
    ctx.fillStyle = '#1a1a1a';
  } else {
    ctx.fillStyle = annotation.strokeColor || style.strokeColor || '#FFFFFF';
  }

  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], x, y + i * lineHeight);
  }
}

async function stitchCaptureResultToImageData(result) {
  const chunks = Array.isArray(result?.chunks) ? result.chunks : [];
  if (!chunks.length) return buildFallbackImageData();
  const canvas = await composeCaptureToCanvas(result);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function drawSelectionExportOverlay(ctx, selectionRender) {
  if (!selectionRender?.enabled || !selectionRender?.mask?.length) return;
  const width = Number(selectionRender.width || 0);
  const height = Number(selectionRender.height || 0);
  if (!width || !height) return;

  const style = selectionRender.style || {};
  if (selectionRender.mask.length !== width * height) {
    // Defensive guard: never clear exported canvas when selection metadata is invalid.
    console.warn('[sitesnap] skipped selection export overlay due to mask size mismatch', {
      expected: width * height,
      actual: selectionRender.mask.length
    });
  } else {
    const baseImage = ctx.getImageData(0, 0, width, height);
    const blended = blendSelectionMaskIntoImageData(
      baseImage,
      selectionRender.mask,
      style.fillColor,
      style.fillOpacity
    );
    if (blended) {
      ctx.putImageData(baseImage, 0, 0);
    }
  }

  const visual = selectionRender.visual;
  if (!visual) return;
  ctx.save();
  ctx.strokeStyle = colorWithOpacity(style.strokeColor, style.strokeOpacity);
  ctx.lineWidth = Number(style.strokeWidth || 1.5);
  ctx.setLineDash(selectionDashArray(style.strokeDash));
  if ((visual.type === 'selectRect' || visual.type === 'selectEllipse') && visual.rect) {
    const { x, y, width: w, height: h } = visual.rect;
    if (visual.type === 'selectEllipse') {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(x, y, w, h);
    }
  }
  if (visual.type === 'lasso' && Array.isArray(visual.points) && visual.points.length > 1) {
    ctx.beginPath();
    ctx.moveTo(visual.points[0].x, visual.points[0].y);
    for (let i = 1; i < visual.points.length; i += 1) {
      ctx.lineTo(visual.points[i].x, visual.points[i].y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function buildExportCanvas(imageData, annotations, style, selectionRender) {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(imageData, 0, 0);
  for (const annotation of annotations || []) {
    if (!annotation) continue;
    ctx.lineWidth = annotation.strokeWidth || style.strokeWidth || 1;
    ctx.strokeStyle = annotation.strokeColor || style.strokeColor || '#FFFFFF';
    if (annotation.kind === 'path' && Array.isArray(annotation.points) && annotation.points.length > 1) {
      if (annotation.isSignature) {
        // Signature: variable-width stroke simulation
        ctx.save();
        ctx.strokeStyle = resolveInkColor({
          annotationStrokeColor: annotation.strokeColor,
          styleStrokeColor: style.strokeColor
        });
        ctx.lineWidth = annotation.strokeWidth || 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < annotation.points.length; i++) {
          const t = i / annotation.points.length;
          ctx.lineWidth = (annotation.strokeWidth || 2) * (0.6 + Math.sin(t * Math.PI) * 0.8);
          ctx.beginPath();
          ctx.moveTo(annotation.points[i-1].x, annotation.points[i-1].y);
          ctx.lineTo(annotation.points[i].x, annotation.points[i].y);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.moveTo(annotation.points[0].x, annotation.points[0].y);
        for (let i = 1; i < annotation.points.length; i += 1) ctx.lineTo(annotation.points[i].x, annotation.points[i].y);
        ctx.stroke();
      }
    }
    if (annotation.kind === 'text') drawTextAnnotation(ctx, annotation, style);
    if (annotation.kind === 'shape' && annotation.rect) {
      const { x, y, width, height } = annotation.rect;
      if (annotation.shapeType === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(x + width/2, y + height/2, Math.max(1, width/2), Math.max(1, height/2), 0, 0, Math.PI*2);
        ctx.stroke();
      } else if (annotation.shapeType === 'line') {
        ctx.beginPath(); ctx.moveTo(x, y + height/2); ctx.lineTo(x + width, y + height/2); ctx.stroke();
      } else if (annotation.shapeType === 'arrow') {
        const headLen = Math.min(20, width * 0.3);
        ctx.beginPath(); ctx.moveTo(x, y + height/2); ctx.lineTo(x + width, y + height/2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + width, y + height/2);
        ctx.lineTo(x + width - headLen, y + height/2 - headLen/2);
        ctx.lineTo(x + width - headLen, y + height/2 + headLen/2);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.strokeRect(x, y, width, height);
      }
    }
  }
  drawSelectionExportOverlay(ctx, selectionRender);
  return canvas;
}

async function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('Failed to encode image output.')); return; }
      resolve(blob);
    }, type, quality);
  });
}

async function buildPdfFromCanvas(canvas, paperSize) {
  const pdf = await PDFDocument.create();
  const paper = resolvePdfPaper(paperSize);
  const pageWidth = paper.width;
  const pageHeight = paper.height;
  const margin = 24;
  const contentWidth = pageWidth - margin * 2;
  const contentHeight = pageHeight - margin * 2;
  const srcSliceHeight = Math.max(1, Math.floor((contentHeight * canvas.width) / contentWidth));
  let offsetY = 0;
  while (offsetY < canvas.height) {
    const sliceHeight = Math.min(srcSliceHeight, canvas.height - offsetY);
    const tile = document.createElement('canvas');
    tile.width = canvas.width;
    tile.height = sliceHeight;
    tile.getContext('2d').drawImage(canvas, 0, offsetY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
    const tileBytes = new Uint8Array(await (await canvasToBlob(tile, 'image/png')).arrayBuffer());
    const image = await pdf.embedPng(tileBytes);
    const drawHeight = (contentWidth * sliceHeight) / canvas.width;
    const page = pdf.addPage([pageWidth, pageHeight]);
    page.drawImage(image, { x: margin, y: pageHeight - margin - drawHeight, width: contentWidth, height: drawHeight });
    offsetY += sliceHeight;
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}

/* ─── Sub-components ─────────────────────────────────────────────────────── */
function SelectionOverlay({ selectionMask, width, height, canvasStyle, overlayRef, selectionStyle, rotationDeg }) {
  useEffect(() => {
    const canvas = overlayRef?.current;
    if (!canvas || !selectionMask || !selectionMask.length || !width || !height) return;
    const viewport = getViewportSize(width, height, rotationDeg);
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    for (let i = 0; i < selectionMask.length; i += 1) {
      if (selectionMask[i]) {
        const px = i * 4;
        const pixel = selectionMaskPixel(selectionMask[i], selectionStyle?.fillColor, selectionStyle?.fillOpacity);
        image.data[px] = pixel.r;
        image.data[px + 1] = pixel.g;
        image.data[px + 2] = pixel.b;
        image.data[px + 3] = pixel.a;
      }
    }
    const source = document.createElement('canvas');
    source.width = width;
    source.height = height;
    source.getContext('2d').putImageData(image, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    applyViewportRotation(ctx, width, height, rotationDeg);
    ctx.drawImage(source, 0, 0);
    ctx.restore();
  }, [overlayRef, rotationDeg, selectionMask, selectionStyle?.fillColor, selectionStyle?.fillOpacity, width, height]);
  if (!selectionMask || !selectionMask.length || !width || !height) return null;
  return (
    <canvas
      ref={overlayRef}
      className="sp-canvas-overlay"
      style={canvasStyle}
      aria-hidden="true"
    />
  );
}

/* Tool icon for tool palette */
function ToolIcon({ name }) {
  return <IconGlyph name={name} size={18} />;
}

/* ─── Main component ─────────────────────────────────────────────────────── */
export default function SidePanelApp() {
  const [status, setStatus] = useState('Initializing…');
  const [markupEnabled, setMarkupEnabled] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showStyleDrawer, setShowStyleDrawer] = useState(false);
  const [context, setContext] = useState(null);
  const [captureHistory, setCaptureHistory] = useState([]);
  const [editor, setEditor] = useState(createEditorRuntimeState({}));
  const [inspector, setInspector] = useState(null);
  const [baseImage, setBaseImage] = useState(null);
  const [workingImage, setWorkingImage] = useState(null);
  const [selectionMask, setSelectionMask] = useState(null);
  const [selectionVisual, setSelectionVisual] = useState(null);
  const [dragStart, setDragStart] = useState(null);
  const [dragCurrent, setDragCurrent] = useState(null);
  const [lassoPoints, setLassoPoints] = useState([]);
  const [featherPx, setFeatherPx] = useState(1);
  const [adjustments, setAdjustments] = useState({ brightness: 0, contrast: 0, saturation: 0, temperature: 0 });
  const [imageHistory, setImageHistory] = useState([]);
  const [imageRedo, setImageRedo] = useState([]);
  const [captureMeta, setCaptureMeta] = useState({ capturedAt: null, url: '' });
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [textComposer, setTextComposer] = useState({ visible: false, value: '', x: 0, y: 0, mode: 'text' });
  const [captureInfoPosition, setCaptureInfoPosition] = useState('top');
  const [captureInfoPlaceByClick, setCaptureInfoPlaceByClick] = useState(false);
  const [captureInfoPendingPlacement, setCaptureInfoPendingPlacement] = useState(false);
  const [captureInfoFontSize, setCaptureInfoFontSize] = useState(14);
  const [shapeType, setShapeType] = useState('rect'); // rect | ellipse | line | arrow
  const [themeMode, setThemeMode] = useState('system');
  const [exportPrefs, setExportPrefs] = useState({ preferred: 'png', jpegQuality: 0.92, pdfPaperSize: 'us-letter-portrait' });

  const canvasRef = useRef(null);
  const canvasWrapRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const autoFitSessionRef = useRef(null);
  const recentCapture = useMemo(
    () => captureHistory.find((entry) => entry?.available !== false) || captureHistory[0] || null,
    [captureHistory]
  );
  const requestedSessionId = useMemo(() => {
    try { return new URLSearchParams(window.location.search).get('session') || null; } catch { return null; }
  }, []);
  const themeMeta = useMemo(() => getThemeCycleA11y(themeMode), [themeMode]);
  const themeIcon = useMemo(() => getThemeModeIcon(themeMode), [themeMode]);
  const [currentSessionId, setCurrentSessionId] = useState(requestedSessionId);
  const activeImage = workingImage || baseImage;
  const pushImageHistory = useCallback((nextImage) => {
    if (!activeImage) return;
    setImageHistory((prev) => [...prev, activeImage].slice(-30));
    setImageRedo([]);
    setBaseImage(nextImage);
    setWorkingImage(nextImage);
  }, [activeImage]);

  const syncEditor = useCallback((next) => { setEditor(createEditorRuntimeState(next)); }, []);

  const refreshWorkspace = useCallback(async () => {
    setStatus('Refreshing…');
    try {
      const [ctx, captureStatus, editorState, inspectorData] = await Promise.all([
        runtimeClient.getContext({}),
        runtimeClient.getCaptureStatus({}),
        runtimeClient.editorInit({}),
        runtimeClient.getInspector({})
      ]);
      setContext(ctx);
      setCaptureHistory(Array.isArray(captureStatus.history) ? captureStatus.history : []);
      const latestHistory = Array.isArray(captureStatus.history) ? captureStatus.history[0] : null;
      setCaptureMeta((prev) => ({
        capturedAt: prev.capturedAt || latestHistory?.ts || Date.now(),
        url: ctx?.url || latestHistory?.url || prev.url || 'about:blank'
      }));
      syncEditor(editorState);
      setInspector(inspectorData);
      setStatus('Ready');
    } catch (error) { setStatus(error.message || 'Refresh failed.'); }
  }, [syncEditor]);

  const loadInitialImage = useCallback(async () => {
    const candidateIds = [currentSessionId, requestedSessionId, (recentCapture?.available === false ? null : recentCapture?.sessionId)]
      .filter((value, index, list) => value && list.indexOf(value) === index);
    for (const candidate of candidateIds) {
      try {
        const result = await runtimeClient.getCaptureResult({ sessionId: candidate });
        const imageData = await stitchCaptureResultToImageData(result);
        setBaseImage(imageData);
        setWorkingImage(imageData);
        const resolvedSessionId = result?.sessionId || candidate;
        setCurrentSessionId((prev) => (prev === resolvedSessionId ? prev : resolvedSessionId));
        setCaptureMeta({ capturedAt: result?.createdAt || recentCapture?.ts || Date.now(), url: result?.url || context?.url || recentCapture?.url || 'about:blank' });
        return;
      } catch {
        // Try next candidate session id.
      }
    }
    setCurrentSessionId(null);
    const fallback = buildFallbackImageData();
    setBaseImage(fallback);
    setWorkingImage(fallback);
    setStatus('No capture available — capture a page to begin.');
  }, [context?.url, currentSessionId, recentCapture?.sessionId, recentCapture?.ts, recentCapture?.url, requestedSessionId]);

  const captureCurrentSite = useCallback(async () => {
    setIsCapturing(true);
    setCaptureProgress(0);
    setStatus('Capturing full page…');
    try {
      const started = await runtimeClient.startScrollCapture({});
      const result = await runtimeClient.getCaptureResult({ sessionId: started.sessionId });
      const imageData = await stitchCaptureResultToImageData(result);
      setBaseImage(imageData);
      setWorkingImage(imageData);
      setCurrentSessionId((prev) => (prev === started.sessionId ? prev : started.sessionId));
      setCaptureMeta({ capturedAt: result?.createdAt || Date.now(), url: result?.url || context?.url || 'about:blank' });
      setSelectionMask(null);
      setSelectionVisual(null);
      setImageHistory([]);
      setImageRedo([]);
      await refreshWorkspace();
      setStatus(`Captured ${started.frameCount} frames`);
    } catch (error) {
      const msg = error?.message || 'Capture failed.';
      if (/No capturable web page is available/i.test(msg)) {
        setStatus('Switch to a web tab, then return and retry capture.');
      } else {
        setStatus(msg);
      }
    }
    finally { setIsCapturing(false); setCaptureProgress(0); }
  }, [context?.url, refreshWorkspace]);

  const exportPng = useCallback(async () => {
    if (!activeImage) { setStatus('No image to export.'); return; }
    try {
      const selectionRender = {
        enabled: Boolean(editor.selectionStyle?.includeInExport && selectionMask?.length),
        mask: selectionMask,
        width: activeImage.width,
        height: activeImage.height,
        style: editor.selectionStyle,
        visual: selectionVisual
      };
      const exportCanvas = buildExportCanvas(activeImage, editor.annotations, editor.style, selectionRender);
      const blob = await canvasToBlob(exportCanvas, 'image/png');
      await downloadBlobViaBackground(blob, `sitesnap-${new Date().toISOString().replaceAll(':', '-')}.png`);
      setStatus('PNG saved.');
    } catch (error) { setStatus(error.message || 'PNG export failed.'); }
  }, [activeImage, editor.annotations, editor.selectionStyle, editor.style, selectionMask, selectionVisual]);

  const exportPdf = useCallback(async () => {
    if (!activeImage) { setStatus('No image to export.'); return; }
    try {
      const selectionRender = {
        enabled: Boolean(editor.selectionStyle?.includeInExport && selectionMask?.length),
        mask: selectionMask,
        width: activeImage.width,
        height: activeImage.height,
        style: editor.selectionStyle,
        visual: selectionVisual
      };
      const exportCanvas = buildExportCanvas(activeImage, editor.annotations, editor.style, selectionRender);
      const pdfBlob = await buildPdfFromCanvas(exportCanvas, exportPrefs.pdfPaperSize);
      await downloadBlobViaBackground(pdfBlob, `sitesnap-${new Date().toISOString().replaceAll(':', '-')}.pdf`);
      setStatus('PDF saved.');
    } catch (error) { setStatus(error.message || 'PDF export failed.'); }
  }, [activeImage, editor.annotations, editor.selectionStyle, editor.style, exportPrefs.pdfPaperSize, selectionMask, selectionVisual]);

  const exportJpeg = useCallback(async () => {
    if (!activeImage) { setStatus('No image to export.'); return; }
    try {
      const selectionRender = {
        enabled: Boolean(editor.selectionStyle?.includeInExport && selectionMask?.length),
        mask: selectionMask,
        width: activeImage.width,
        height: activeImage.height,
        style: editor.selectionStyle,
        visual: selectionVisual
      };
      const exportCanvas = buildExportCanvas(activeImage, editor.annotations, editor.style, selectionRender);
      const options = getCanvasExportOptions('jpeg', exportPrefs.jpegQuality);
      const blob = await canvasToBlob(exportCanvas, options.mimeType, options.quality);
      await downloadBlobViaBackground(blob, `sitesnap-${new Date().toISOString().replaceAll(':', '-')}${options.extension}`);
      setStatus(`JPEG saved (${Math.round(options.quality * 100)}%).`);
    } catch (error) { setStatus(error.message || 'JPEG export failed.'); }
  }, [activeImage, editor.annotations, editor.selectionStyle, editor.style, exportPrefs.jpegQuality, selectionMask, selectionVisual]);

  useEffect(() => { refreshWorkspace(); }, [refreshWorkspace]);
  useEffect(() => { loadInitialImage(); }, [loadInitialImage]);
  useEffect(() => {
    getStoredThemeMode().then((mode) => setThemeMode(mode)).catch(() => undefined);
    return subscribeThemeMode((mode) => setThemeMode(mode));
  }, []);

  useEffect(() => {
    const listener = (changes, areaName) => {
      if (areaName !== 'session') return;
      if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.CAPTURE_STATE)) return;
      refreshWorkspace().catch(() => undefined);
      loadInitialImage().catch(() => undefined);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [loadInitialImage, refreshWorkspace]);

  useEffect(() => {
    let disposed = false;
    getUserSettings()
      .then((settings) => {
        if (disposed) return;
        setExportPrefs({
          preferred: normalizeExportFormat(settings.capture?.imageFormat, { allowPdf: true, fallback: 'png' }),
          jpegQuality: clampJpegQuality(settings.capture?.jpegQuality),
          pdfPaperSize: settings.capture?.pdfPaperSize || 'us-letter-portrait'
        });
      })
      .catch(() => undefined);

    const listener = (changes, areaName) => {
      if (areaName !== 'local') return;
      if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.USER_SETTINGS)) return;
      const next = changes[STORAGE_KEYS.USER_SETTINGS]?.newValue || {};
      setExportPrefs({
        preferred: normalizeExportFormat(next?.capture?.imageFormat, { allowPdf: true, fallback: 'png' }),
        jpegQuality: clampJpegQuality(next?.capture?.jpegQuality),
        pdfPaperSize: next?.capture?.pdfPaperSize || 'us-letter-portrait'
      });
    };

    chrome.storage.onChanged.addListener(listener);
    return () => {
      disposed = true;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

  useEffect(() => {
    const listener = (message) => {
      if (message?.type === MESSAGE_TYPES.CAPTURE_PROGRESS) {
        const p = message.payload || {};
        setCaptureProgress(Number(p.progress || 0));
        setStatus(`Capturing… ${p.progress || 0}%`);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  const toCanvasPoint = useCallback((event) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const viewportPoint = {
      x: ((event.clientX - rect.left) * canvas.width) / Math.max(1, rect.width),
      y: ((event.clientY - rect.top) * canvas.height) / Math.max(1, rect.height)
    };
    if (!activeImage) return viewportPoint;
    const basePoint = viewportToBasePoint(
      viewportPoint,
      activeImage.width,
      activeImage.height,
      normalizeRightAngle(editor.viewport.rotationDeg || 0)
    );
    return {
      x: Math.max(0, Math.min(activeImage.width, basePoint.x)),
      y: Math.max(0, Math.min(activeImage.height, basePoint.y))
    };
  }, [activeImage, editor.viewport.rotationDeg]);

  const normalizePointerForSelection = useCallback((point) => {
    if (!activeImage) return point;
    return normalizeSelectionPoint(point, activeImage.width, activeImage.height, { round: true });
  }, [activeImage]);

  const annotationPointToOverlay = useCallback((x, y) => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.width || !canvas.height || !activeImage) return { left: 8, top: 8 };
    const rect = canvas.getBoundingClientRect();
    const viewportPoint = baseToViewportPoint(
      { x: Number(x || 0), y: Number(y || 0) },
      activeImage.width,
      activeImage.height,
      normalizeRightAngle(editor.viewport.rotationDeg || 0)
    );
    return {
      left: Math.max(8, Math.min(rect.width - 240, ((viewportPoint.x * rect.width) / canvas.width) + 8)),
      top: Math.max(8, Math.min(rect.height - 120, ((viewportPoint.y * rect.height) / canvas.height) + 8))
    };
  }, [activeImage, editor.viewport.rotationDeg]);

  const addTextAnnotation = useCallback(async ({ text, x, y, textAlign = 'left', isNote = false, fontSize, strokeColor }) => {
    if (!activeImage || !isMeaningfulText(text)) return false;
    const clamped = clampPoint(x, y, activeImage.width, activeImage.height, 10);
    const effectiveFontSize = Math.max(10, Number(fontSize || editor.style.fontSize));
    const effectiveStrokeColor = resolveInkColor({
      annotationStrokeColor: strokeColor,
      styleStrokeColor: editor.style.strokeColor
    });
    const next = await runtimeClient.addAnnotation({
      opId: opId(),
      annotation: {
        id: opId(), entityId: opId(), kind: 'text', layer: 'annotation',
        zIndex: editor.annotations.length + 1, text: text.trim(),
        x: clamped.x, y: clamped.y, textAlign,
        isNote,
        strokeColor: effectiveStrokeColor,
        fontFamily: editor.style.fontFamily,
        fontSize: effectiveFontSize,
        lineHeight: Math.round(effectiveFontSize * 1.3)
      }
    });
    syncEditor(next);
    return true;
  }, [activeImage, editor.annotations.length, editor.style.fontFamily, editor.style.fontSize, editor.style.strokeColor, syncEditor]);

  const buildCaptureInfoText = useCallback(() => {
    return formatCaptureMetadata({
      capturedAt: captureMeta.capturedAt || recentCapture?.ts || Date.now(),
      url: captureMeta.url || context?.url || recentCapture?.url || 'about:blank',
      browserName: detectBrowserName(window.navigator?.userAgent || '')
    });
  }, [captureMeta.capturedAt, captureMeta.url, context?.url, recentCapture?.ts, recentCapture?.url]);

  const insertCaptureInfoAt = useCallback(async (x, y, textAlign = 'center') => {
    if (!activeImage) return;
    const clamped = clampPoint(x, y, activeImage.width, activeImage.height, 10);
    const annotation = buildCaptureInfoAnnotation({
      id: opId(),
      entityId: opId(),
      zIndex: editor.annotations.length + 1,
      text: buildCaptureInfoText(),
      x: clamped.x,
      y: clamped.y,
      textAlign,
      style: editor.style,
      captureInfoFontSize
    });
    const next = await runtimeClient.addAnnotation({ opId: opId(), annotation });
    syncEditor(next);
    const ok = true;
    setStatus(ok ? 'Capture info inserted.' : 'Unable to insert.');
  }, [activeImage, buildCaptureInfoText, captureInfoFontSize, editor.annotations.length, editor.style, syncEditor]);

  const applySelectionMask = useCallback(async (mask, mode = 'replace', visual = null) => {
    if (!activeImage || !mask) return;
    const feathered = featherMask(mask, activeImage.width, activeImage.height, featherPx);
    setSelectionMask(feathered);
    if (visual) setSelectionVisual(visual);
    const meta = { width: activeImage.width, height: activeImage.height, pixels: feathered.reduce((acc, item) => acc + (item ? 1 : 0), 0) };
    const next = await runtimeClient.applySelection({ opId: opId(), mode, featherPx, maskRef: meta, selections: [{ type: mode, at: Date.now() }] });
    syncEditor(next);
  }, [activeImage, featherPx, syncEditor]);

  const submitTextComposer = useCallback(async () => {
    if (!textComposer.visible || !isMeaningfulText(textComposer.value)) { setStatus('Text cannot be empty.'); return; }
    const isNote = textComposer.mode === 'note';
    const ok = await addTextAnnotation({ text: textComposer.value, x: textComposer.x, y: textComposer.y, textAlign: 'left', isNote });
    if (ok) { setTextComposer((p) => ({ ...p, visible: false, value: '' })); setStatus(isNote ? 'Note added.' : 'Text added.'); }
  }, [addTextAnnotation, textComposer]);

  const startCaptureInfoInsert = useCallback(async () => {
    if (!activeImage) { setStatus('No image loaded.'); return; }
    if (captureInfoPlaceByClick) { setCaptureInfoPendingPlacement(true); setStatus('Click canvas to place.'); return; }
    const point = anchorToCanvasPoint(captureInfoPosition, activeImage.width, activeImage.height, 26);
    const textAlign = ['top', 'bottom', 'center'].includes(captureInfoPosition) ? 'center' : 'left';
    await insertCaptureInfoAt(point.x, point.y, textAlign);
  }, [activeImage, captureInfoPlaceByClick, captureInfoPosition, insertCaptureInfoAt]);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeImage) return;
    const rotationDeg = normalizeRightAngle(editor.viewport.rotationDeg || 0);
    const viewport = getViewportSize(activeImage.width, activeImage.height, rotationDeg);
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    applyViewportRotation(ctx, activeImage.width, activeImage.height, rotationDeg);
    const source = document.createElement('canvas');
    source.width = activeImage.width;
    source.height = activeImage.height;
    source.getContext('2d').putImageData(activeImage, 0, 0);
    ctx.drawImage(source, 0, 0);

    for (const annotation of editor.annotations) {
      if (!annotation) continue;
      ctx.lineWidth = annotation.strokeWidth || editor.style.strokeWidth;
      ctx.strokeStyle = annotation.strokeColor || editor.style.strokeColor;
      ctx.fillStyle = annotation.strokeColor || editor.style.strokeColor;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (annotation.kind === 'path' && Array.isArray(annotation.points) && annotation.points.length > 1) {
        if (annotation.isSignature) {
          // Signature: variable-width stroke using selected ink color.
          ctx.save();
          ctx.strokeStyle = resolveInkColor({
            annotationStrokeColor: annotation.strokeColor,
            styleStrokeColor: editor.style.strokeColor
          });
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let i = 1; i < annotation.points.length; i++) {
            const t = i / annotation.points.length;
            ctx.lineWidth = (annotation.strokeWidth || 2) * (0.6 + Math.sin(t * Math.PI) * 0.8);
            ctx.beginPath();
            ctx.moveTo(annotation.points[i-1].x, annotation.points[i-1].y);
            ctx.lineTo(annotation.points[i].x, annotation.points[i].y);
            ctx.stroke();
          }
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.moveTo(annotation.points[0].x, annotation.points[0].y);
          for (let i = 1; i < annotation.points.length; i += 1) ctx.lineTo(annotation.points[i].x, annotation.points[i].y);
          ctx.stroke();
        }
      }
      if (annotation.kind === 'text') drawTextAnnotation(ctx, annotation, editor.style);
      if (annotation.kind === 'shape' && annotation.rect) {
        const { x, y, width, height } = annotation.rect;
        if (annotation.shapeType === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(x + width/2, y + height/2, Math.max(1, width/2), Math.max(1, height/2), 0, 0, Math.PI*2);
          ctx.stroke();
        } else if (annotation.shapeType === 'line') {
          ctx.beginPath(); ctx.moveTo(x, y + height/2); ctx.lineTo(x + width, y + height/2); ctx.stroke();
        } else if (annotation.shapeType === 'arrow') {
          const headLen = Math.min(20, Math.max(8, width * 0.25));
          ctx.beginPath(); ctx.moveTo(x, y + height/2); ctx.lineTo(x + width - headLen * 0.6, y + height/2); ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + width, y + height/2);
          ctx.lineTo(x + width - headLen, y + height/2 - headLen/2);
          ctx.lineTo(x + width - headLen, y + height/2 + headLen/2);
          ctx.closePath(); ctx.fillStyle = annotation.strokeColor || editor.style.strokeColor; ctx.fill();
        } else {
          ctx.strokeRect(x, y, width, height);
        }
      }
    }

    // Draw / signature trail preview
    if (dragStart && lassoPoints.length > 1 && (editor.tool === 'draw' || editor.tool === 'signature')) {
      const selectedInk = resolveInkColor({ styleStrokeColor: editor.style.strokeColor });
      ctx.strokeStyle = selectedInk;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = editor.tool === 'signature' ? Math.max(2, editor.style.strokeWidth + 1) : 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
      for (let i = 1; i < lassoPoints.length; i += 1) ctx.lineTo(lassoPoints[i].x, lassoPoints[i].y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Lasso selection preview
    if (dragStart && lassoPoints.length > 1 && editor.tool === 'lasso') {
      const smoothed = smoothLassoPoints(
        lassoPoints,
        editor.selectionStyle?.lassoSmoothing,
        activeImage.width,
        activeImage.height
      );
      ctx.strokeStyle = colorWithOpacity(editor.selectionStyle?.strokeColor, editor.selectionStyle?.strokeOpacity);
      ctx.lineWidth = Number(editor.selectionStyle?.strokeWidth || 1.5);
      ctx.setLineDash(selectionDashArray(editor.selectionStyle?.strokeDash));
      ctx.beginPath();
      ctx.moveTo(smoothed[0].x, smoothed[0].y);
      for (let i = 1; i < smoothed.length; i += 1) ctx.lineTo(smoothed[i].x, smoothed[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Shape drag preview
    if (dragStart && dragCurrent && editor.tool === 'shape') {
      const sx = Math.min(dragStart.x, dragCurrent.x);
      const sy = Math.min(dragStart.y, dragCurrent.y);
      const sw = Math.abs(dragCurrent.x - dragStart.x);
      const sh = Math.abs(dragCurrent.y - dragStart.y);
      ctx.strokeStyle = editor.style.strokeColor || '#FFFFFF';
      ctx.lineWidth = editor.style.strokeWidth || 1.5;
      ctx.setLineDash([6, 4]);
      if (shapeType === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(sx + sw/2, sy + sh/2, Math.max(1, sw/2), Math.max(1, sh/2), 0, 0, Math.PI*2);
        ctx.stroke();
      } else if (shapeType === 'line') {
        ctx.beginPath(); ctx.moveTo(sx, sy + sh/2); ctx.lineTo(sx + sw, sy + sh/2); ctx.stroke();
      } else {
        ctx.strokeRect(sx, sy, sw, sh);
      }
      ctx.setLineDash([]);
    }
    // Rect/Ellipse selection preview
    if (dragStart && dragCurrent && (editor.tool === 'selectRect' || editor.tool === 'selectEllipse')) {
      const sx = Math.min(dragStart.x, dragCurrent.x);
      const sy = Math.min(dragStart.y, dragCurrent.y);
      const sw = Math.abs(dragCurrent.x - dragStart.x);
      const sh = Math.abs(dragCurrent.y - dragStart.y);
      ctx.strokeStyle = colorWithOpacity(editor.selectionStyle?.strokeColor, editor.selectionStyle?.strokeOpacity);
      ctx.lineWidth = Number(editor.selectionStyle?.strokeWidth || 1.5);
      ctx.setLineDash(selectionDashArray(editor.selectionStyle?.strokeDash));
      if (editor.tool === 'selectEllipse') {
        ctx.beginPath();
        ctx.ellipse(sx + sw / 2, sy + sh / 2, Math.max(1, sw / 2), Math.max(1, sh / 2), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(sx, sy, sw, sh);
      }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }, [activeImage, dragCurrent, dragStart, editor.annotations, editor.selectionStyle, editor.style, editor.tool, editor.viewport.rotationDeg, lassoPoints, shapeType]);

  useEffect(() => { renderCanvas(); }, [renderCanvas]);

  const canvasVisualStyle = useMemo(() => {
    if (!activeImage) return {};
    const rotationDeg = normalizeRightAngle(editor.viewport.rotationDeg || 0);
    const viewport = getViewportSize(activeImage.width, activeImage.height, rotationDeg);
    const zoom = Math.max(0.1, Number(editor.viewport.zoom || 1));
    return {
      width: `${Math.round(viewport.width * zoom)}px`,
      height: `${Math.round(viewport.height * zoom)}px`
    };
  }, [activeImage, editor.viewport.rotationDeg, editor.viewport.zoom]);

  const applyFitWidth = useCallback(async ({ force = false } = {}) => {
    if (!activeImage || !canvasWrapRef.current) return;
    const targetSession = currentSessionId || requestedSessionId || 'fallback';
    if (!force && autoFitSessionRef.current === targetSession) return;
    const zoom = computeFitWidthZoom({
      imageWidth: activeImage.width,
      imageHeight: activeImage.height,
      rotationDeg: editor.viewport.rotationDeg || 0,
      containerWidth: canvasWrapRef.current.clientWidth
    });
    const next = await runtimeClient.setView({ opId: opId(), patch: { zoom, fitMode: 'fitWidth' } });
    syncEditor(next);
    autoFitSessionRef.current = targetSession;
  }, [activeImage, currentSessionId, editor.viewport.rotationDeg, requestedSessionId, syncEditor]);

  useEffect(() => {
    applyFitWidth({ force: false }).catch(() => undefined);
  }, [applyFitWidth]);

  useEffect(() => {
    if (import.meta.env.PROD) return;
    if (!selectionMask || !selectionMask.length) return;
    const mainCanvas = canvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!mainCanvas || !overlayCanvas) return;
    const drift = computeOverlayDriftMetrics(
      mainCanvas.getBoundingClientRect(),
      overlayCanvas.getBoundingClientRect()
    );
    if (drift.maxDelta > 1.5) {
      // Non-blocking runtime signal to detect future transform/layout regressions.
      console.warn('[sitesnap] selection overlay drift detected', {
        entryPath: window.location.pathname,
        sessionId: requestedSessionId,
        drift
      });
    }
  }, [requestedSessionId, selectionMask, editor.viewport.rotationDeg, editor.viewport.zoom, activeImage?.width, activeImage?.height]);

  // Auto-open style drawer when adjustColor tool is selected
  useEffect(() => {
    if (editor.tool === 'adjustColor') setShowStyleDrawer(true);
    if (editor.tool !== 'text' && editor.tool !== 'note') setTextComposer((p) => ({ ...p, visible: false }));
  }, [editor.tool, activeImage]);

  const handlePointerDown = useCallback(async (event) => {
    if (!activeImage) return;
    const rawPoint = toCanvasPoint(event);
    const isSelectionTool = editor.tool === 'selectRect' || editor.tool === 'selectEllipse' || editor.tool === 'lasso';
    const point = isSelectionTool ? normalizePointerForSelection(rawPoint) : rawPoint;
    if (captureInfoPendingPlacement) {
      await insertCaptureInfoAt(point.x, point.y, 'left');
      setCaptureInfoPendingPlacement(false);
      return;
    }
    // Pan tool: use pointer capture and direct scroll manipulation
    if (editor.tool === 'view') {
      const canvas = event.currentTarget;
      const container = canvas.closest('.sp-canvas-wrap') || canvas.parentElement;
      canvas.setPointerCapture(event.pointerId);
      setDragStart({ screenX: event.screenX, screenY: event.screenY, scrollLeft: container.scrollLeft, scrollTop: container.scrollTop, container });
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (editor.tool === 'text' || editor.tool === 'note') {
      const overlayPoint = annotationPointToOverlay(point.x, point.y);
      setTextComposer({ visible: true, value: editor.tool === 'note' ? '' : '', x: point.x, y: point.y, left: overlayPoint.left, top: overlayPoint.top, mode: editor.tool });
      setStatus('Type and click Add.');
      return;
    }
    setDragStart(point);
    setDragCurrent(point);
    setLassoPoints([point]);
  }, [activeImage, annotationPointToOverlay, captureInfoPendingPlacement, editor.tool, insertCaptureInfoAt, normalizePointerForSelection, toCanvasPoint]);

  const handlePointerMove = useCallback((event) => {
    if (!activeImage) return;
    // Pan / View tool
    if (editor.tool === 'view' && dragStart?.container) {
      const dx = event.screenX - dragStart.screenX;
      const dy = event.screenY - dragStart.screenY;
      dragStart.container.scrollLeft = dragStart.scrollLeft - dx;
      dragStart.container.scrollTop = dragStart.scrollTop - dy;
      return;
    }
    if (!dragStart) return;
    const rawPoint = toCanvasPoint(event);
    const isSelectionTool = editor.tool === 'selectRect' || editor.tool === 'selectEllipse' || editor.tool === 'lasso';
    const point = isSelectionTool ? normalizePointerForSelection(rawPoint) : rawPoint;
    setDragCurrent(point);
    if (editor.tool === 'draw' || editor.tool === 'signature' || editor.tool === 'lasso') {
      setLassoPoints((prev) => [...prev, point]);
    }
  }, [activeImage, dragStart, editor.tool, normalizePointerForSelection, toCanvasPoint]);

  const handlePointerUp = useCallback(async (event) => {
    // Pan tool cleanup
    if (editor.tool === 'view') {
      const canvas = event.currentTarget;
      canvas.style.cursor = 'grab';
      setDragStart(null);
      return;
    }
    if (!dragStart || !activeImage) return;
    const rawPoint = toCanvasPoint(event);
    const isSelectionTool = editor.tool === 'selectRect' || editor.tool === 'selectEllipse' || editor.tool === 'lasso';
    const point = isSelectionTool ? normalizePointerForSelection(rawPoint) : rawPoint;
    const rect = normalizeSelectionRect(dragStart, point, activeImage.width, activeImage.height);

    if (editor.tool === 'selectRect') {
      await applySelectionMask(
        maskFromRect(activeImage.width, activeImage.height, rect),
        'replace',
        { type: 'selectRect', rect }
      );
      setStatus('Rect selection applied.');
    }
    if (editor.tool === 'selectEllipse') {
      await applySelectionMask(
        maskFromEllipse(activeImage.width, activeImage.height, rect),
        'replace',
        { type: 'selectEllipse', rect }
      );
      setStatus('Ellipse selection applied.');
    }
    if (editor.tool === 'lasso') {
      // Auto-close the lasso polygon back to the start point before computing mask
      const closedPoints = lassoPoints.length > 2 ? [...lassoPoints, lassoPoints[0]] : lassoPoints;
      const normalizedPolygon = normalizeSelectionPolygon(closedPoints, activeImage.width, activeImage.height);
      const smoothedPolygon = smoothLassoPoints(
        normalizedPolygon,
        editor.selectionStyle?.lassoSmoothing,
        activeImage.width,
        activeImage.height
      );
      await applySelectionMask(
        maskFromPolygon(activeImage.width, activeImage.height, smoothedPolygon.map((item) => [item.x, item.y])),
        'replace',
        { type: 'lasso', points: smoothedPolygon }
      );
      setStatus('Lasso applied.');
    }
    if (editor.tool === 'draw') {
      if (lassoPoints.length > 1) {
        const next = await runtimeClient.addAnnotation({
          opId: opId(),
          annotation: {
            id: opId(), entityId: opId(), kind: 'path', layer: 'annotation',
            zIndex: editor.annotations.length + 1, points: lassoPoints,
            strokeColor: editor.style.strokeColor,
            strokeWidth: editor.style.strokeWidth
          }
        });
        syncEditor(next);
        setStatus('Path added.');
      }
    }
    if (editor.tool === 'signature') {
      if (lassoPoints.length > 1) {
        const next = await runtimeClient.addAnnotation({
          opId: opId(),
          annotation: {
            id: opId(), entityId: opId(), kind: 'path', layer: 'annotation',
            isSignature: true,
            zIndex: editor.annotations.length + 1, points: lassoPoints,
            strokeColor: resolveInkColor({ styleStrokeColor: editor.style.strokeColor }),
            strokeWidth: Math.max(2, editor.style.strokeWidth + 1)
          }
        });
        syncEditor(next);
        setStatus('Signature added.');
      }
    }
    if (editor.tool === 'shape') {
      const next = await runtimeClient.addAnnotation({
        opId: opId(),
        annotation: {
          id: opId(), entityId: opId(), kind: 'shape', layer: 'annotation',
          zIndex: editor.annotations.length + 1, rect, shapeType,
          strokeColor: editor.style.strokeColor, strokeWidth: editor.style.strokeWidth
        }
      });
      syncEditor(next);
      setStatus('Shape inserted.');
    }
    setDragStart(null);
    setDragCurrent(null);
    setLassoPoints([]);
  }, [activeImage, applySelectionMask, dragStart, editor.annotations.length, editor.selectionStyle?.lassoSmoothing, editor.style.strokeColor, editor.style.strokeWidth, editor.tool, lassoPoints, normalizePointerForSelection, syncEditor, toCanvasPoint]);

  useEffect(() => {
    const keyListener = async (event) => {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      const editingText = activeTag === 'input' || activeTag === 'textarea' || document.activeElement?.isContentEditable;
      if (editingText) { if (event.key === 'Escape') { setTextComposer((p) => ({ ...p, visible: false })); setCaptureInfoPendingPlacement(false); } return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          const next = await runtimeClient.historyStep({ opId: opId(), direction: 'redo' });
          syncEditor(next);
          setImageRedo((prev) => { if (!prev.length) return prev; const t = prev[prev.length - 1]; setImageHistory((h) => [...h, activeImage].slice(-30)); setWorkingImage(t); return prev.slice(0, -1); });
        } else {
          const next = await runtimeClient.historyStep({ opId: opId(), direction: 'undo' });
          syncEditor(next);
          setImageHistory((prev) => { if (!prev.length) return prev; const t = prev[prev.length - 1]; setImageRedo((r) => [...r, activeImage].slice(-30)); setWorkingImage(t); return prev.slice(0, -1); });
        }
      }
      if (event.key === 'Escape') {
        setSelectionMask(null); setSelectionVisual(null); setDragStart(null); setLassoPoints([]);
        setTextComposer((p) => ({ ...p, visible: false }));
        setCaptureInfoPendingPlacement(false);
        setWorkingImage(activeImage || baseImage);
      }
    };
    window.addEventListener('keydown', keyListener);
    return () => window.removeEventListener('keydown', keyListener);
  }, [activeImage, baseImage, syncEditor]);

  /* ─── Render ─────────────────────────────────────────────────────────── */
  return (
    <div className="sp-root">
      {/* ── STICKY HEADER / MENU BAR ── */}
      <header className="sp-header">
        <div className="sp-header-brand">
          <BrandMark size={16} gradientId="sidepanelBrandGrad" />
          <span className="sp-brand-name">{BRAND_NAME}</span>
        </div>

        {/* File menu group */}
        <nav className="sp-menubar" aria-label="Editor menu bar">
          <div className="sp-menu-group">
            <button type="button" className="sp-menu-btn focus-ring-oled" onClick={captureCurrentSite} disabled={isCapturing} title="Capture full page (Ctrl+Shift+C)">
              <IconGlyph name="camera" size={14} />
              {recentCapture ? 'New Capture' : 'Capture'}
            </button>
            <button type="button" className="sp-menu-btn sp-menu-btn--danger focus-ring-oled"
              disabled={!recentCapture || isCapturing}
              title="Discard current capture"
              onClick={async () => {
                if (!recentCapture?.sessionId) return;
                const ok = window.confirm('Discard this capture? This cannot be undone.');
                if (!ok) return;
                try {
                  await runtimeClient.deleteCapture({ sessionId: recentCapture.sessionId });
                  setCaptureMeta({ capturedAt: null, url: '' });
                  setBaseImage(null);
                  setWorkingImage(null);
                  setSelectionMask(null);
                  setSelectionVisual(null);
                  setImageHistory([]);
                  setImageRedo([]);
                  await refreshWorkspace();
                  setStatus('Capture discarded.');
                } catch (e) { setStatus(e.message || 'Discard failed.'); }
              }}>
              <IconGlyph name="discard" size={14} />
              Discard
            </button>
            <button type="button" className="sp-menu-btn focus-ring-oled" onClick={refreshWorkspace} title="Refresh workspace metadata">
              <IconGlyph name="refresh" size={14} />
              Refresh
            </button>
          </div>

          <div className="sp-menu-sep" />

          <div className="sp-menu-group">
            <button type="button" className="sp-menu-btn focus-ring-oled"
              onClick={async () => { const next = await runtimeClient.historyStep({ opId: opId(), direction: 'undo' }); syncEditor(next); setImageHistory((prev) => { if (!prev.length) return prev; const t = prev[prev.length - 1]; setImageRedo((r) => [...r, activeImage].slice(-30)); setWorkingImage(t); return prev.slice(0, -1); }); }}
              title="Undo (Ctrl+Z)"
            >
              <IconGlyph name="undo" size={14} />
              Undo
            </button>
            <button type="button" className="sp-menu-btn focus-ring-oled"
              onClick={async () => { const next = await runtimeClient.historyStep({ opId: opId(), direction: 'redo' }); syncEditor(next); setImageRedo((prev) => { if (!prev.length) return prev; const t = prev[prev.length - 1]; setImageHistory((h) => [...h, activeImage].slice(-30)); setWorkingImage(t); return prev.slice(0, -1); }); }}
              title="Redo (Ctrl+Shift+Z)"
            >
              <IconGlyph name="redo" size={14} />
              Redo
            </button>
          </div>

          <div className="sp-menu-sep" />

          <div className="sp-menu-group">
            <div className="sp-zoom-control">
              <button type="button" className="sp-zoom-btn focus-ring-oled" title="Zoom out"
                onClick={async () => syncEditor(await runtimeClient.setView({ opId: opId(), patch: { zoom: Math.max(0.1, (editor.viewport.zoom || 1) - 0.1) } }))}>−</button>
              <input
                type="range" min="10" max="400" step="5"
                value={Math.round((editor.viewport.zoom || 1) * 100)}
                className="sp-zoom-slider"
                aria-label="Zoom level"
                onChange={async (e) => syncEditor(await runtimeClient.setView({ opId: opId(), patch: { zoom: Number(e.target.value) / 100 } }))}
              />
              <button type="button" className="sp-zoom-btn focus-ring-oled" title="Zoom in"
                onClick={async () => syncEditor(await runtimeClient.setView({ opId: opId(), patch: { zoom: Math.min(4, (editor.viewport.zoom || 1) + 0.1) } }))}>+</button>
              <span className="sp-zoom-label" aria-live="polite">{toDisplayPercent(editor.viewport.zoom)}</span>
            </div>
            <button type="button" className="sp-menu-btn focus-ring-oled" title="Fit to window"
              onClick={async () => applyFitWidth({ force: true })}>
              Fit
            </button>
            <button type="button" className="sp-menu-btn focus-ring-oled" title="Rotate 90° counter-clockwise"
              onClick={async () => syncEditor(await runtimeClient.setView({ opId: opId(), patch: { rotationDeg: (editor.viewport.rotationDeg || 0) - 90 } }))}>
              <IconGlyph name="rotate" size={14} />
              Rotate
            </button>
          </div>

          <div className="sp-menu-sep" />

          <div className="sp-menu-group">
            <button
              type="button"
              className="sp-menu-btn sp-menu-btn--primary focus-ring-oled"
              onClick={exportPng}
              title="Export PNG"
            >
              <IconGlyph name="png" size={14} />
              PNG
            </button>
            <button
              type="button"
              className="sp-menu-btn sp-menu-btn--primary focus-ring-oled"
              onClick={exportJpeg}
              title={`Export JPEG (${Math.round(clampJpegQuality(exportPrefs.jpegQuality) * 100)}% quality)`}
            >
              <IconGlyph name="download" size={14} />
              JPEG
            </button>
            <button
              type="button"
              className="sp-menu-btn sp-menu-btn--primary focus-ring-oled"
              onClick={exportPdf}
              title="Export PDF"
            >
              <IconGlyph name="pdf" size={14} />
              PDF
            </button>
          </div>

          <div className="sp-menu-sep" />

          <div className="sp-menu-group">
            <button type="button" className={`sp-menu-btn focus-ring-oled ${markupEnabled ? 'sp-menu-btn--active' : ''}`}
              onClick={() => setMarkupEnabled((v) => !v)} aria-pressed={markupEnabled}>
              Markup
            </button>
            <button type="button" className={`sp-menu-btn focus-ring-oled ${showInspector ? 'sp-menu-btn--active' : ''}`}
              onClick={() => setShowInspector((v) => !v)} aria-pressed={showInspector}>
              Inspector
            </button>
          </div>

          <div className="sp-menu-sep" />

          <div className="sp-menu-group">
            <button
              type="button"
              className="sp-menu-btn focus-ring-oled"
              onClick={async () => {
                const nextMode = cycleThemeMode(themeMode);
                await persistThemeMode(nextMode);
              }}
              aria-label={themeMeta.label}
              title={themeMeta.title}
            >
              <IconGlyph name={themeIcon} size={14} />
              Theme
            </button>
            <button
              type="button"
              className="sp-menu-btn focus-ring-oled"
              onClick={() => openSettingsPage().catch((error) => setStatus(error.message || 'Unable to open settings.'))}
              title="Open settings"
              aria-label="Open settings"
            >
              <IconGlyph name="settings" size={14} />
              Settings
            </button>
          </div>

          <div className="sp-menu-sep" />

          <div className="sp-menu-group">
            <a
              href={BRAND_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="support-cta support-cta--compact focus-ring-oled"
              title="Support SiteSnap"
              aria-label="Buy me a coffee"
            >
              <IconGlyph name="coffee" size={14} />
              <span className="support-cta-label">Buy me a coffee</span>
            </a>
          </div>
        </nav>
      </header>

      {/* Capture progress strip */}
      {isCapturing && (
        <div className="sp-capture-strip" role="status">
          <div className="sp-capture-strip-fill" style={{ width: `${captureProgress}%` }} />
          <span className="sp-capture-strip-label">{captureProgress}%</span>
        </div>
      )}

      {/* ── BODY: tool palette + canvas + inspector ── */}
      <div className="sp-body">
        {/* Tool Palette (left column) */}
        {markupEnabled && (
          <aside className="sp-tool-palette" aria-label="Tool palette">
            {TOOLBAR_TOOLS.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className={`sp-tool-btn focus-ring-oled ${editor.tool === tool.id ? 'sp-tool-btn--active' : ''}`}
                data-active={editor.tool === tool.id}
                aria-pressed={editor.tool === tool.id}
                title={tool.label}
                onClick={async () => syncEditor(await runtimeClient.setTool({ opId: opId(), tool: tool.id }))}
              >
                <ToolIcon name={tool.icon} />
                <span className="sp-tool-btn-label">{tool.label.split(' ')[0]}</span>
              </button>
            ))}

            <div className="sp-tool-sep" />

            {/* Style Drawer Toggle */}
            <button
              type="button"
              className={`sp-tool-btn focus-ring-oled ${showStyleDrawer ? 'sp-tool-btn--active' : ''}`}
              title="Style options"
              onClick={() => setShowStyleDrawer((v) => !v)}
            >
              <IconGlyph name="adjustments" size={18} />
              <span className="sp-tool-btn-label">Style</span>
            </button>
          </aside>
        )}

        {/* Canvas Area */}
        <main className="sp-canvas-area">
          {/* Style Drawer (slides in below toolbar on small screen, inline on side) */}
          {markupEnabled && showStyleDrawer && (
            <div className="sp-style-drawer">
              <div className="sp-style-drawer-inner">
                <div className="sp-style-row">
                  <label className="sp-style-label">
                    Ink color
                    <input type="color" className="sp-color-input focus-ring-oled"
                      value={editor.style.strokeColor}
                      onChange={async (e) => syncEditor(await runtimeClient.setStyle({ opId: opId(), patch: { strokeColor: e.target.value } }))} />
                  </label>
                  {['text', 'note'].includes(editor.tool) && (
                    <label className="sp-style-label">
                      Text size <span className="sp-style-value">{Math.round(Number(editor.style.fontSize || 14))}px</span>
                      <input
                        type="range"
                        min="10"
                        max="72"
                        value={Math.round(Number(editor.style.fontSize || 14))}
                        className="sp-range"
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setStyle({ opId: opId(), patch: { fontSize: Number(e.target.value) || 14 } }))}
                      />
                    </label>
                  )}
                  <label className="sp-style-label">
                    Capture info size <span className="sp-style-value">{captureInfoFontSize}px</span>
                    <input
                      type="range"
                      min="10"
                      max="72"
                      value={captureInfoFontSize}
                      className="sp-range"
                      onChange={(e) => setCaptureInfoFontSize(Number(e.target.value) || 14)}
                    />
                  </label>
                  <label className="sp-style-label">
                    Feather <span className="sp-style-value">{featherPx}px</span>
                    <input type="range" min="0" max="8" value={featherPx} className="sp-range" onChange={(e) => setFeatherPx(Number(e.target.value) || 0)} />
                  </label>
                </div>

                {['selectRect', 'selectEllipse', 'lasso'].includes(editor.tool) && (
                  <div className="sp-style-row sp-style-row--adjust">
                    <label className="sp-style-label">
                      Selection stroke
                      <input
                        type="color"
                        className="sp-color-input focus-ring-oled"
                        value={editor.selectionStyle.strokeColor}
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { strokeColor: e.target.value } }))}
                      />
                    </label>
                    <label className="sp-style-label">
                      Stroke opacity <span className="sp-style-value">{Math.round((editor.selectionStyle.strokeOpacity || 0) * 100)}%</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round((editor.selectionStyle.strokeOpacity || 0) * 100)}
                        className="sp-range"
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { strokeOpacity: Number(e.target.value) / 100 } }))}
                      />
                    </label>
                    <label className="sp-style-label">
                      Stroke width <span className="sp-style-value">{Number(editor.selectionStyle.strokeWidth || 0).toFixed(1)}px</span>
                      <input
                        type="range"
                        min="1"
                        max="12"
                        step="0.5"
                        value={editor.selectionStyle.strokeWidth || 1.5}
                        className="sp-range"
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { strokeWidth: Number(e.target.value) } }))}
                      />
                    </label>
                    <label className="sp-style-label sp-style-label--inline">
                      Stroke dash
                      <select
                        className="sp-select focus-ring-oled"
                        value={editor.selectionStyle.strokeDash}
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { strokeDash: e.target.value } }))}
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                    </label>
                    <label className="sp-style-label">
                      Selection fill
                      <input
                        type="color"
                        className="sp-color-input focus-ring-oled"
                        value={editor.selectionStyle.fillColor}
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { fillColor: e.target.value } }))}
                      />
                    </label>
                    <label className="sp-style-label">
                      Fill opacity <span className="sp-style-value">{Math.round((editor.selectionStyle.fillOpacity || 0) * 100)}%</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round((editor.selectionStyle.fillOpacity || 0) * 100)}
                        className="sp-range"
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { fillOpacity: Number(e.target.value) / 100 } }))}
                      />
                    </label>
                    {editor.tool === 'lasso' && (
                      <label className="sp-style-label">
                        Lasso smoothing <span className="sp-style-value">{Math.round((editor.selectionStyle.lassoSmoothing || 0) * 100)}%</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={Math.round((editor.selectionStyle.lassoSmoothing || 0) * 100)}
                          className="sp-range"
                          onChange={async (e) =>
                            syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { lassoSmoothing: Number(e.target.value) / 100 } }))}
                        />
                      </label>
                    )}
                    <label className="sp-style-label sp-style-label--checkbox">
                      <input
                        type="checkbox"
                        checked={editor.selectionStyle.includeInExport !== false}
                        onChange={async (e) =>
                          syncEditor(await runtimeClient.setSelectionStyle({ opId: opId(), patch: { includeInExport: e.target.checked } }))}
                      />
                      Include selection in export
                    </label>
                  </div>
                )}

                <div className="sp-style-row sp-style-row--adjust">
                  {['brightness', 'contrast', 'saturation', 'temperature'].map((key) => (
                    <label key={key} className="sp-style-label">
                      {key.charAt(0).toUpperCase() + key.slice(1)} <span className="sp-style-value">{adjustments[key] >= 0 ? '+' : ''}{adjustments[key]}</span>
                      <input type="range" min="-100" max="100" value={adjustments[key]} className="sp-range"
                        onChange={(e) => {
                          const next = { ...adjustments, [key]: Number(e.target.value) };
                          setAdjustments(next);
                          if (baseImage) setWorkingImage(applyColorAdjustments(baseImage, next));
                        }} />
                    </label>
                  ))}
                </div>

                <div className="sp-style-actions">
                  <button type="button" className="sp-action-btn focus-ring-oled"
                    onClick={async () => { if (!baseImage) return; pushImageHistory(applyColorAdjustments(baseImage, adjustments)); const next = await runtimeClient.applyAdjust({ opId: opId(), adjustments, previewOnly: false, commit: true }); syncEditor(next); setStatus('Adjustment committed.'); }}>
                    Commit Adjust
                  </button>

                  <label className="sp-style-label sp-style-label--inline">
                    Shape type
                    <select className="sp-select focus-ring-oled" value={shapeType} onChange={(e) => setShapeType(e.target.value)}>
                      {SHAPE_TYPES.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                    </select>
                  </label>
                  <label className="sp-style-label sp-style-label--inline">
                    Capture info
                    <select className="sp-select focus-ring-oled" value={captureInfoPosition} onChange={(e) => setCaptureInfoPosition(e.target.value)}>
                      {CAPTURE_INFO_POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                  <label className="sp-style-label sp-style-label--checkbox">
                    <input type="checkbox" checked={captureInfoPlaceByClick} onChange={(e) => { setCaptureInfoPlaceByClick(e.target.checked); if (!e.target.checked) setCaptureInfoPendingPlacement(false); }} />
                    Place by click
                  </label>
                  <button type="button" className="sp-action-btn focus-ring-oled" onClick={startCaptureInfoInsert}>Insert Info</button>
                  <button type="button" className="sp-action-btn focus-ring-oled"
                    onClick={async () => { const data = await runtimeClient.getInspector({}); setInspector(data); setStatus('Inspector refreshed.'); }}>
                    Refresh Inspector
                  </button>
                  <button type="button" className="sp-action-btn focus-ring-oled" onClick={async () => syncEditor(await runtimeClient.scanForms({ opId: opId() }))}>
                    Scan Forms
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Canvas stage */}
          <div className="sp-canvas-stage">
            <div className="sp-canvas-wrap" ref={canvasWrapRef}>
              <canvas
                ref={canvasRef}
                className="sp-canvas"
                style={{
                  ...canvasVisualStyle,
                  cursor: editor.tool === 'view' ? 'grab' : 'crosshair'
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                aria-label="Editor canvas — use mouse to draw, select, or annotate"
              />
              <SelectionOverlay
                selectionMask={selectionMask}
                width={activeImage?.width || 0}
                height={activeImage?.height || 0}
                canvasStyle={canvasVisualStyle}
                overlayRef={overlayCanvasRef}
                selectionStyle={editor.selectionStyle}
                rotationDeg={editor.viewport.rotationDeg || 0}
              />
              {textComposer.visible && (
                <div className="sp-text-composer" style={{ left: `${textComposer.left || 8}px`, top: `${textComposer.top || 8}px` }}>
                  <p className="sp-text-composer-label">{textComposer.mode === 'note' ? 'Add Note' : 'Add Text'}</p>
                  <label className="sp-style-label">
                    Text size <span className="sp-style-value">{Math.round(Number(editor.style.fontSize || 14))}px</span>
                    <input
                      type="range"
                      min="10"
                      max="72"
                      value={Math.round(Number(editor.style.fontSize || 14))}
                      className="sp-range"
                      onChange={async (e) =>
                        syncEditor(await runtimeClient.setStyle({ opId: opId(), patch: { fontSize: Number(e.target.value) || 14 } }))}
                    />
                  </label>
                  <textarea
                    className="sp-text-composer-input focus-ring-oled"
                    value={textComposer.value}
                    onChange={(e) => setTextComposer((p) => ({ ...p, value: e.target.value }))}
                    placeholder={textComposer.mode === 'note' ? 'Write a note…' : 'Write text…'}
                    autoFocus
                  />
                  <div className="sp-text-composer-actions">
                    <button type="button" className="sp-action-btn focus-ring-oled" onClick={submitTextComposer}>Add</button>
                    <button type="button" className="sp-action-btn focus-ring-oled" onClick={() => setTextComposer((p) => ({ ...p, visible: false, value: '' }))}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
            <div className="sp-canvas-meta" aria-live="off">
              <span>Tool: <strong>{editor.tool}</strong></span>
              <span aria-label={`${activeImage?.width || 0} by ${activeImage?.height || 0} pixels`}>{activeImage?.width || 0}×{activeImage?.height || 0}px</span>
              <span>Zoom: {toDisplayPercent(editor.viewport.zoom)}</span>
            </div>
          </div>
        </main>

        {/* Inspector Panel (right column) */}
        {showInspector && (
          <aside className="sp-inspector" aria-label="Inspector">
            <div className="sp-inspector-section">
              <p className="sp-inspector-heading">Document</p>
              <dl className="sp-inspector-dl">
                <div><dt>File</dt><dd>{inspector?.fileName || 'Untitled'}</dd></div>
                <div><dt>Type</dt><dd>{inspector?.documentType || editor.document.type}</dd></div>
                <div><dt>Size</dt><dd>{activeImage ? `${activeImage.width}×${activeImage.height}px` : (inspector?.size && inspector.size !== 'Unknown' ? inspector.size : '—')}</dd></div>
                <div><dt>Pages</dt><dd>{inspector?.pageCount || editor.document.pageCount || 1}</dd></div>
                <div><dt>Annotations</dt><dd>{editor.annotations.length}</dd></div>
              </dl>
            </div>

            {(editor.forms || []).length > 0 && (
              <div className="sp-inspector-section">
                <p className="sp-inspector-heading">Detected Forms</p>
                <ul className="sp-forms-list">
                  {(editor.forms || []).slice(0, 5).map((field) => (
                    <li key={field.id}>
                      <label className="sp-form-label" htmlFor={`form-field-${field.id}`}>{field.label || field.id}</label>
                      <input
                        id={`form-field-${field.id}`}
                        className="sp-form-input focus-ring-oled"
                        value={field.value || ''}
                        onChange={async (e) => syncEditor(await runtimeClient.setFormValue({ opId: opId(), id: field.id, value: e.target.value }))}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="sp-inspector-section">
              <p className="sp-inspector-heading">Capture</p>
              <dl className="sp-inspector-dl">
                <div>
                  <dt>URL</dt>
                  <dd className="sp-inspector-url">
                    {(() => {
                      try {
                        const url = captureMeta.url || '';
                        if (!url || url === 'about:blank') return '—';
                        const parsed = new URL(url);
                        // Only link out to real web pages; anything else
                        // (including javascript:/data: URLs) renders as text.
                        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                          return url;
                        }
                        return (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="sp-inspector-url-link"
                            title={url}
                          >
                            {parsed.hostname || url}
                          </a>
                        );
                      } catch {
                        return captureMeta.url || '—';
                      }
                    })()}
                  </dd>
                </div>
                <div><dt>Session</dt><dd>{recentCapture?.sessionId?.slice(0, 12) || '—'}</dd></div>
              </dl>
            </div>
          </aside>
        )}
      </div>

      {/* Status bar */}
      <div className="sp-status-bar" role="status" aria-live="polite">
        {isCapturing
          ? <span className="sp-status-capturing">⏳ {status}</span>
          : <span>{status}</span>
        }
        <span className="sp-status-right">{recentCapture ? `${recentCapture.frameCount || '?'} frames` : 'No capture'}</span>
      </div>
    </div>
  );
}
