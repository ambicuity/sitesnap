import '../styles/main.css';
import { PDFDocument } from 'pdf-lib';
import { composeCaptureToCanvas } from '../shared/capture-compositor.js';
import { downloadBlobViaBackground } from '../shared/downloads.js';
import { applyEditorOperation, createInitialEditorState } from '../shared/editor-state.js';
import { computeSmartPageSlices } from '../shared/pdf-split.js';
import { BRAND_NAME, BRAND_SUPPORT_URL, getBrandMarkSvg } from '../shared/brand.js';
import { runtimeClient } from '../shared/runtime.js';
import { renderIconSvg } from '../shared/ui-icons.jsx';
import { openSettingsPage } from '../shared/navigation.js';
import { applyUiPreferencesToDocument, initializeUiPreferences } from '../shared/ui-preferences.js';
import { STORAGE_KEYS } from '../shared/constants.js';
import { clampJpegQuality, getCanvasExportOptions, normalizeExportFormat } from '../shared/export-formats.js';
import { resolvePdfPaper } from '../shared/pdf-paper.js';
import { getUserSettings } from '../shared/settings.js';
import {
  applyThemeToDocument,
  cycleThemeMode,
  getSystemPrefersDark,
  getThemeCycleA11y,
  getThemeModeIcon,
  initializeDocumentTheme,
  persistThemeMode,
  resolveEffectiveTheme
} from '../shared/theme.js';
import {
  computeTextLineHeight,
  drawAnnotation,
  drawSelectionPreviewRect,
  drawWatermarkFooter,
  getEffectiveCrop,
  normalizeRect,
  TEXT_STYLE_DEFAULTS
} from './rendering.js';
import {
  applyToolButtonState,
  formatActiveToolLabel,
  normalizeEditorTool,
  resolveToolButton
} from './tooling.js';

function escapeHTML(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getSessionId() {
  const params = new URLSearchParams(window.location.search);
  return params.get('session');
}

function rowWhitespaceScore(ctx, y, width) {
  const row = ctx.getImageData(0, y, width, 1).data;
  let bright = 0;
  let flat = 0;
  for (let i = 0; i < row.length; i += 16) {
    const r = row[i];
    const g = row[i + 1];
    const b = row[i + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    bright += (r + g + b) / 3;
    flat += 255 - (max - min);
  }
  return bright * 0.65 + flat * 0.35;
}

function isLowInkRow(ctx, y, width) {
  const row = ctx.getImageData(0, y, width, 1).data;
  let nonBlank = 0;
  let samples = 0;
  for (let i = 0; i < row.length; i += 32) {
    const r = row[i];
    const g = row[i + 1];
    const b = row[i + 2];
    const luma = (r * 299 + g * 587 + b * 114) / 1000;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (luma < 222 || spread > 18) {
      nonBlank += 1;
    }
    samples += 1;
  }
  return nonBlank / Math.max(1, samples) < 0.025;
}

function detectContentBands(ctx, width, height) {
  const bands = [];
  let start = null;
  const stride = 4;
  for (let y = 0; y < height; y += stride) {
    const lowInk = isLowInkRow(ctx, y, width);
    if (!lowInk && start === null) {
      start = y;
    }
    if (lowInk && start !== null) {
      bands.push({ y: start, height: Math.max(1, y - start) });
      start = null;
    }
  }
  if (start !== null) {
    bands.push({ y: start, height: Math.max(1, height - start) });
  }
  return bands.filter((band) => band.height >= 90);
}

async function buildPdfBlobFromCanvas(canvas, paperSize) {
  const paper = resolvePdfPaper(paperSize);
  const pageWidth = paper.width;
  const pageHeight = paper.height;
  const margin = 24;
  const contentWidth = pageWidth - margin * 2;
  const contentHeight = pageHeight - margin * 2;
  const targetSliceHeight = Math.max(400, Math.floor((contentHeight / contentWidth) * canvas.width));

  const analysis = document.createElement('canvas');
  analysis.width = canvas.width;
  analysis.height = canvas.height;
  const analysisCtx = analysis.getContext('2d', { willReadFrequently: true });
  analysisCtx.drawImage(canvas, 0, 0);

  const contentBands = detectContentBands(analysisCtx, canvas.width, canvas.height);
  const sourceBands = contentBands.length ? contentBands : [{ y: 0, height: canvas.height }];
  const slices = [];
  for (const band of sourceBands) {
    const localSlices = computeSmartPageSlices({
      totalHeight: band.height,
      targetSliceHeight,
      minSliceHeight: Math.floor(targetSliceHeight * 0.62),
      maxSearchOffset: 130,
      rowScore: (localY) => rowWhitespaceScore(analysisCtx, band.y + localY, canvas.width)
    });
    for (const localSlice of localSlices) {
      slices.push({
        y: band.y + localSlice.y,
        height: localSlice.height
      });
    }
  }

  const pdf = await PDFDocument.create();
  for (const slice of slices) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    const tile = document.createElement('canvas');
    tile.width = canvas.width;
    tile.height = slice.height;
    const tileCtx = tile.getContext('2d');
    tileCtx.drawImage(canvas, 0, slice.y, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
    const pngBytes = await (await fetch(tile.toDataURL('image/png'))).arrayBuffer();
    const pngImage = await pdf.embedPng(pngBytes);
    page.drawImage(pngImage, {
      x: margin,
      y: margin,
      width: contentWidth,
      height: (contentWidth / tile.width) * tile.height
    });
  }
  const bytes = await pdf.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

function canvasToBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas output.'));
          return;
        }
        resolve(blob);
      },
      type,
      quality
    );
  });
}

function sanitizeFilenamePart(value) {
  const cleaned = String(value || 'capture')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .toLowerCase();
  // Non-latin titles (e.g. CJK) sanitize to an empty string — fall back instead
  // of producing filenames like `sitesnap--<stamp>.png`.
  return cleaned || 'capture';
}

async function triggerDownload(blob, filename) {
  return downloadBlobViaBackground(blob, filename);
}

function shiftAnnotationForCrop(annotation, crop) {
  const payload = annotation?.payload || {};
  const shiftedPayload = {
    ...payload,
    x: Number(payload.x || 0) - crop.x,
    y: Number(payload.y || 0) - crop.y
  };
  return { ...annotation, payload: shiftedPayload };
}

function shouldSkipShiftedAnnotation(shifted, width, height) {
  const p = shifted.payload || {};
  if (p.width && p.height) {
    if (p.x >= width || p.y >= height) return true;
    if (p.x + p.width <= 0 || p.y + p.height <= 0) return true;
  }
  return false;
}

async function boot() {
  applyThemeToDocument(resolveEffectiveTheme('system', getSystemPrefersDark()));
  applyUiPreferencesToDocument();
  let currentThemeMode = 'system';
  const cleanupTheme = await initializeDocumentTheme((mode) => {
    currentThemeMode = mode;
    const button = document.querySelector('.js-theme-cycle');
    if (!button) return;
    const { title, label } = getThemeCycleA11y(mode);
    button.title = title;
    button.setAttribute('aria-label', label);
    button.innerHTML = renderIconSvg(getThemeModeIcon(mode), { size: 14, className: 'sp-menu-icon-svg' });
  });
  const cleanupUiPrefs = await initializeUiPreferences();

  const sessionId = getSessionId();
  if (!sessionId) {
    document.body.innerHTML = '<p style="padding:16px;color:white">Missing capture session id.</p>';
    cleanupTheme?.();
    cleanupUiPrefs?.();
    return;
  }

  const app = document.querySelector('#app');
  app.innerHTML = `
    <div class="sp-root" style="height:100vh;display:flex;flex-direction:column;">
      <header class="sp-header" role="banner">
        <div class="sp-header-brand" aria-label="SiteSnap editor">
          ${getBrandMarkSvg({ size: 20, gradientId: 'editorBrandGrad' })}
          <span class="sp-brand-name">${BRAND_NAME}</span>
        </div>

        <nav class="sp-menubar" aria-label="Editor controls">
          <div class="sp-menu-group" role="group" aria-label="Drawing tools">
            <button class="sp-menu-btn js-tool focus-ring-oled" data-tool="crop" aria-pressed="false" title="Crop (C)">
              ${renderIconSvg('crop', { size: 14, className: 'sp-menu-icon-svg' })}
              Crop
            </button>
            <button class="sp-menu-btn js-tool focus-ring-oled" data-tool="blur" aria-pressed="false" title="Blur (B)">
              ${renderIconSvg('blur', { size: 14, className: 'sp-menu-icon-svg' })}
              Blur
            </button>
            <button class="sp-menu-btn js-tool focus-ring-oled" data-tool="highlight" aria-pressed="false" title="Highlight (H)">
              ${renderIconSvg('highlight', { size: 14, className: 'sp-menu-icon-svg' })}
              Highlight
            </button>
            <button class="sp-menu-btn js-tool focus-ring-oled" data-tool="text" aria-pressed="false" title="Text (T)">
              ${renderIconSvg('text', { size: 14, className: 'sp-menu-icon-svg' })}
              Text
            </button>
          </div>

          <div class="sp-menu-sep" role="separator" aria-hidden="true"></div>

          <div class="sp-menu-group" role="group" aria-label="Edit actions">
            <button class="sp-menu-btn js-undo focus-ring-oled" title="Undo (Ctrl+Z)" aria-label="Undo">
              ${renderIconSvg('undo', { size: 14, className: 'sp-menu-icon-svg' })}
              Undo
            </button>
            <button class="sp-menu-btn js-redo focus-ring-oled" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              ${renderIconSvg('redo', { size: 14, className: 'sp-menu-icon-svg' })}
              Redo
            </button>
            <button class="sp-menu-btn js-clear focus-ring-oled" title="Clear annotations" aria-label="Clear annotations">
              ${renderIconSvg('clear', { size: 14, className: 'sp-menu-icon-svg' })}
              Clear
            </button>
          </div>

          <div class="sp-menu-sep" role="separator" aria-hidden="true"></div>

          <div class="sp-menu-group" role="group" aria-label="Style options">
            <label class="sp-menu-btn" style="cursor:default;gap:6px;" title="Toggle URL watermark">
              ${renderIconSvg('watermark', { size: 14, className: 'sp-menu-icon-svg' })}
              <input type="checkbox" class="js-watermark" style="accent-color:var(--oled-accent);" aria-label="Embed watermark" />
              Watermark
            </label>
          </div>

          <div class="sp-menu-sep" role="separator" aria-hidden="true"></div>

          <div class="sp-menu-group" role="group" aria-label="Export">
            <button class="sp-menu-btn sp-menu-btn--primary js-export-png focus-ring-oled" title="Export PNG (Ctrl+Shift+S)" aria-label="Export as PNG">
              ${renderIconSvg('png', { size: 14, className: 'sp-menu-icon-svg' })}
              PNG
            </button>
            <button class="sp-menu-btn sp-menu-btn--primary js-export-jpeg focus-ring-oled" title="Export JPEG" aria-label="Export as JPEG">
              ${renderIconSvg('download', { size: 14, className: 'sp-menu-icon-svg' })}
              JPEG
            </button>
            <button class="sp-menu-btn sp-menu-btn--primary js-export-pdf focus-ring-oled" title="Export PDF" aria-label="Export as PDF">
              ${renderIconSvg('pdf', { size: 14, className: 'sp-menu-icon-svg' })}
              PDF
            </button>
          </div>
        </nav>

        <div class="sp-header-meta" style="margin-left:auto;flex-shrink:0;display:flex;align-items:center;gap:10px;">
          <button
            type="button"
            class="sp-menu-btn js-theme-cycle focus-ring-oled"
            title="Theme: system. Click to switch to light."
            aria-label="Theme mode system. Switch to light."
          >
            ${renderIconSvg('device-desktop', { size: 14, className: 'sp-menu-icon-svg' })}
          </button>
          <button
            type="button"
            class="sp-menu-btn js-open-settings focus-ring-oled"
            title="Open settings"
            aria-label="Open settings"
          >
            ${renderIconSvg('settings', { size: 14, className: 'sp-menu-icon-svg' })}
          </button>
          <a
            href="${escapeHTML(BRAND_SUPPORT_URL)}"
            target="_blank"
            rel="noopener noreferrer"
            class="support-cta support-cta--compact focus-ring-oled"
            title="Support SiteSnap"
            aria-label="Buy me a coffee"
          >
            ${renderIconSvg('coffee', { size: 14, className: 'sp-menu-icon-svg' })}
            <span class="support-cta-label">Buy me a coffee</span>
          </a>
          <span class="micro js-meta sp-header-meta-text" aria-live="off" style="white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis;"></span>
          <span class="micro js-active-tool" aria-live="off" style="white-space:nowrap;color:#66d4ff;"></span>
          <span class="micro js-status" role="status" aria-live="polite" style="color:var(--oled-accent);white-space:nowrap;">Loading…</span>
        </div>
      </header>

      <div class="sp-canvas-stage" style="flex:1;display:flex;flex-direction:column;min-height:0;">
        <div class="sp-canvas-wrap js-canvas-wrap" style="flex:1;display:flex;align-items:flex-start;justify-content:center;padding:16px;position:relative;">
          <canvas class="js-canvas" style="max-width:100%;max-height:100%;border-radius:12px;cursor:crosshair;" aria-label="Editor canvas"></canvas>
          <div class="sp-text-composer js-text-composer" style="display:none;">
            <p class="sp-text-composer-label">Add Text</p>
            <label class="sp-style-label">
              Text size <span class="sp-style-value js-text-size-value">14px</span>
              <input type="range" min="10" max="72" value="14" class="sp-range js-text-size" />
            </label>
            <textarea class="sp-text-composer-input js-text-input focus-ring-oled" placeholder="Write text…"></textarea>
            <div class="sp-text-composer-actions">
              <button type="button" class="sp-action-btn js-text-add focus-ring-oled">Add</button>
              <button type="button" class="sp-action-btn js-text-cancel focus-ring-oled">Cancel</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const meta = app.querySelector('.js-meta');
  const status = app.querySelector('.js-status');
  const activeToolLabel = app.querySelector('.js-active-tool');
  const canvasWrap = app.querySelector('.js-canvas-wrap');
  const canvas = app.querySelector('.js-canvas');
  const watermarkToggle = app.querySelector('.js-watermark');
  const textComposer = app.querySelector('.js-text-composer');
  const textInput = app.querySelector('.js-text-input');
  const textSizeInput = app.querySelector('.js-text-size');
  const textSizeValue = app.querySelector('.js-text-size-value');
  const themeCycleButton = app.querySelector('.js-theme-cycle');
  const openSettingsButton = app.querySelector('.js-open-settings');
  if (!textComposer || !textInput || !textSizeInput || !textSizeValue) {
    throw new Error('Unable to initialize text composer controls.');
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to initialize editor canvas.');
  }

  let captureResult = await runtimeClient.getCaptureResult({ sessionId });
  let editorState = createInitialEditorState(captureResult.editorState || {});
  let activeTool = normalizeEditorTool('crop');
  let dragStart = null;
  let dragCurrent = null;
  let textAnchor = null;
  let textFontSize = TEXT_STYLE_DEFAULTS.fontSize;
  let baseCanvas = document.createElement('canvas');
  let exportPreferences = { preferred: 'png', jpegQuality: 0.92, pdfPaperSize: 'us-letter-portrait' };
  let cleanupSettingsSync = () => undefined;

  if (themeCycleButton) {
    const { title, label } = getThemeCycleA11y(currentThemeMode);
    themeCycleButton.title = title;
    themeCycleButton.setAttribute('aria-label', label);
    themeCycleButton.innerHTML = renderIconSvg(getThemeModeIcon(currentThemeMode), { size: 14, className: 'sp-menu-icon-svg' });
    themeCycleButton.addEventListener('click', async () => {
      const nextMode = cycleThemeMode(currentThemeMode);
      await persistThemeMode(nextMode);
      currentThemeMode = nextMode;
      const nextMeta = getThemeCycleA11y(nextMode);
      themeCycleButton.title = nextMeta.title;
      themeCycleButton.setAttribute('aria-label', nextMeta.label);
      themeCycleButton.innerHTML = renderIconSvg(getThemeModeIcon(nextMode), { size: 14, className: 'sp-menu-icon-svg' });
    });
  }

  if (openSettingsButton) {
    openSettingsButton.addEventListener('click', () => {
      openSettingsPage().catch((error) => setStatus(error.message || 'Unable to open settings.'));
    });
  }

  meta.textContent = `${captureResult.tabTitle || 'Untitled'} • ${captureResult.metrics.fullHeight}px`;

  function setStatus(message) {
    status.textContent = message;
  }

  function updatePreferredExportUI() {
    const jpegButton = app.querySelector('.js-export-jpeg');
    if (jpegButton) {
      jpegButton.title = `Export JPEG (${Math.round(clampJpegQuality(exportPreferences.jpegQuality) * 100)}% quality)`;
    }
  }

  function setActiveTool(nextTool) {
    activeTool = normalizeEditorTool(nextTool);
    applyToolButtonState(app, activeTool);
    activeToolLabel.textContent = formatActiveToolLabel(activeTool);
    if (activeTool !== 'text') {
      closeTextComposer();
    }
  }

  function getCurrentCrop() {
    return getEffectiveCrop(editorState, baseCanvas.width, baseCanvas.height);
  }

  function basePointFromEvent(event) {
    const displayCrop = getCurrentCrop();
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const localX = Math.floor((event.clientX - rect.left) * scaleX);
    const localY = Math.floor((event.clientY - rect.top) * scaleY);
    return {
      x: displayCrop.x + clamp(localX, 0, displayCrop.width),
      y: displayCrop.y + clamp(localY, 0, displayCrop.height)
    };
  }

  function placeTextComposer(point) {
    const displayCrop = getCurrentCrop();
    const rect = canvas.getBoundingClientRect();
    const localX = point.x - displayCrop.x;
    const localY = point.y - displayCrop.y;
    const displayX = (localX / Math.max(1, canvas.width)) * rect.width;
    const displayY = (localY / Math.max(1, canvas.height)) * rect.height;
    const composerWidth = 220;
    const composerHeight = 180;
    const left = clamp(displayX + 8, 8, Math.max(8, rect.width - composerWidth - 8));
    const top = clamp(displayY + 8, 8, Math.max(8, rect.height - composerHeight - 8));
    textComposer.style.left = `${left}px`;
    textComposer.style.top = `${top}px`;
  }

  function openTextComposer(point) {
    textAnchor = point;
    placeTextComposer(point);
    textInput.value = '';
    textSizeInput.value = String(textFontSize);
    textSizeValue.textContent = `${textFontSize}px`;
    textComposer.style.display = 'block';
    textInput.focus();
    setStatus('Type text and click Add.');
  }

  function closeTextComposer() {
    textAnchor = null;
    textInput.value = '';
    textComposer.style.display = 'none';
  }

  async function stitchChunks(result) {
    const composedCanvas = await composeCaptureToCanvas(result);
    const maxHeight = 30000;
    const downScale = composedCanvas.height > maxHeight ? maxHeight / composedCanvas.height : 1;
    const finalWidth = Math.max(1, Math.floor(composedCanvas.width * downScale));
    const finalHeight = Math.max(1, Math.floor(composedCanvas.height * downScale));
    baseCanvas = document.createElement('canvas');
    baseCanvas.width = finalWidth;
    baseCanvas.height = finalHeight;
    const baseCtx = baseCanvas.getContext('2d');
    if (!baseCtx) {
      throw new Error('Unable to initialize capture canvas.');
    }
    baseCtx.drawImage(
      composedCanvas,
      0,
      0,
      composedCanvas.width,
      composedCanvas.height,
      0,
      0,
      finalWidth,
      finalHeight
    );
  }

  function renderCanvas(previewRect = null) {
    const crop = getCurrentCrop();
    canvas.width = crop.width;
    canvas.height = crop.height;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(baseCanvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);

    for (const annotation of editorState.annotations) {
      const shifted = shiftAnnotationForCrop(annotation, crop);
      if (shouldSkipShiftedAnnotation(shifted, canvas.width, canvas.height)) {
        continue;
      }
      drawAnnotation(ctx, shifted);
    }

    if (previewRect && (activeTool === 'crop' || activeTool === 'blur' || activeTool === 'highlight')) {
      drawSelectionPreviewRect(ctx, previewRect, crop);
    }
  }

  async function persistOperation(operation) {
    editorState = applyEditorOperation(editorState, operation);
    await runtimeClient.applyEditorOp({ sessionId, operation });
    renderCanvas();
  }

  function buildOutputCanvas() {
    const output = document.createElement('canvas');
    const crop = getCurrentCrop();
    output.width = crop.width;
    output.height = crop.height;
    const outputCtx = output.getContext('2d');
    outputCtx.drawImage(baseCanvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    for (const annotation of editorState.annotations) {
      const shifted = shiftAnnotationForCrop(annotation, crop);
      if (shouldSkipShiftedAnnotation(shifted, output.width, output.height)) {
        continue;
      }
      drawAnnotation(outputCtx, shifted);
    }
    if (watermarkToggle.checked) {
      drawWatermarkFooter(outputCtx, output, captureResult.url || 'about:blank');
    }
    return output;
  }

  async function runEditorExport({ exportPng, exportJpeg, exportLabel }) {
    const output = buildOutputCanvas();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    let hostPart = 'sitesnap';
    try {
      hostPart = new URL(captureResult.url || 'https://sitesnap.local').hostname || 'sitesnap';
    } catch {
      hostPart = 'sitesnap';
    }
    const base = sanitizeFilenamePart(captureResult.tabTitle || hostPart || 'sitesnap');
    let exportMeta = {
      watermarkEnabled: Boolean(watermarkToggle.checked)
    };
    if (exportPng) {
      const pngBlob = await canvasToBlob(output, 'image/png');
      await triggerDownload(pngBlob, `sitesnap-${base}-${stamp}.png`);
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        setStatus('PNG downloaded & copied to clipboard.');
      } catch {
        setStatus('PNG downloaded.');
      }
      exportMeta = {
        ...exportMeta,
        pngBytes: pngBlob.size
      };
    } else if (exportJpeg) {
      const options = getCanvasExportOptions('jpeg', exportPreferences.jpegQuality);
      const jpegBlob = await canvasToBlob(output, options.mimeType, options.quality);
      await triggerDownload(jpegBlob, `sitesnap-${base}-${stamp}${options.extension}`);
      exportMeta = {
        ...exportMeta,
        jpegBytes: jpegBlob.size,
        jpegQuality: options.quality
      };
    } else {
      const pdfBlob = await buildPdfBlobFromCanvas(output, exportPreferences.pdfPaperSize);
      await triggerDownload(pdfBlob, `sitesnap-${base}-${stamp}.pdf`);
      exportMeta = {
        ...exportMeta,
        pdfBytes: pdfBlob.size
      };
    }
    await runtimeClient.exportCapture({
      sessionId,
      exportMeta
    });
    setStatus(`${exportLabel} downloaded.`);
  }

  async function submitTextComposer() {
    const value = String(textInput.value || '').trim();
    if (!textAnchor || !value) {
      setStatus('Text cannot be empty.');
      return;
    }
    try {
      const anchor = { ...textAnchor };
      const fontSize = Math.max(10, Number(textFontSize || TEXT_STYLE_DEFAULTS.fontSize));
      await persistOperation({
        type: 'text',
        payload: {
          x: anchor.x,
          y: anchor.y,
          text: value,
          fontFamily: TEXT_STYLE_DEFAULTS.fontFamily,
          fontSize,
          lineHeight: computeTextLineHeight(fontSize),
          textAlign: 'left',
          color: TEXT_STYLE_DEFAULTS.color
        }
      });
      closeTextComposer();
      setStatus('Text added.');
    } catch (error) {
      setStatus(`Text add failed: ${error?.message || 'unknown error'}`);
    }
  }

  await stitchChunks(captureResult);
  try {
    const settings = await getUserSettings();
    exportPreferences = {
      preferred: normalizeExportFormat(settings.capture?.imageFormat, { allowPdf: true, fallback: 'png' }),
      jpegQuality: clampJpegQuality(settings.capture?.jpegQuality),
      pdfPaperSize: settings.capture?.pdfPaperSize || 'us-letter-portrait'
    };
  } catch {
    exportPreferences = { preferred: 'png', jpegQuality: 0.92, pdfPaperSize: 'us-letter-portrait' };
  }
  const settingsListener = (changes, areaName) => {
    if (areaName !== 'local') return;
    if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.USER_SETTINGS)) return;
    const next = changes[STORAGE_KEYS.USER_SETTINGS]?.newValue || {};
    exportPreferences = {
      preferred: normalizeExportFormat(next?.capture?.imageFormat, { allowPdf: true, fallback: 'png' }),
      jpegQuality: clampJpegQuality(next?.capture?.jpegQuality),
      pdfPaperSize: next?.capture?.pdfPaperSize || 'us-letter-portrait'
    };
    updatePreferredExportUI();
  };
  chrome.storage.onChanged.addListener(settingsListener);
  cleanupSettingsSync = () => chrome.storage.onChanged.removeListener(settingsListener);

  watermarkToggle.checked = editorState.watermarkEnabled !== false;
  textSizeInput.value = String(textFontSize);
  textSizeValue.textContent = `${textFontSize}px`;
  setActiveTool(activeTool);
  updatePreferredExportUI();
  renderCanvas();
  setStatus('Ready.');

  app.addEventListener('click', async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const toolButton = resolveToolButton(target);
    if (toolButton) {
      setActiveTool(toolButton.dataset.tool);
      return;
    }

    const button = target.closest('button');
    if (!button) {
      return;
    }

    if (button.classList.contains('js-text-add')) {
      await submitTextComposer();
      return;
    }
    if (button.classList.contains('js-text-cancel')) {
      closeTextComposer();
      renderCanvas();
      setStatus('Text canceled.');
      return;
    }
    if (button.classList.contains('js-discard')) {
      const confirmed = window.confirm('Discard this capture and close this editor tab? This cannot be undone.');
      if (!confirmed) return;
      try {
        await runtimeClient.deleteCapture({ sessionId });
        setStatus('Capture discarded.');
        setTimeout(() => window.close(), 600);
      } catch (err) {
        setStatus(`Discard failed: ${err.message}`);
      }
      return;
    }
    if (button.classList.contains('js-undo')) {
      await persistOperation({ type: 'undo' });
      return;
    }
    if (button.classList.contains('js-redo')) {
      await persistOperation({ type: 'redo' });
      return;
    }
    if (button.classList.contains('js-clear')) {
      await persistOperation({ type: 'clear' });
      return;
    }
    if (button.classList.contains('js-export-png') || button.classList.contains('js-export-jpeg') || button.classList.contains('js-export-pdf')) {
      const exportPng = button.classList.contains('js-export-png');
      const exportJpeg = button.classList.contains('js-export-jpeg');
      const exportLabel = exportPng ? 'PNG' : (exportJpeg ? 'JPEG' : 'PDF');
      setStatus(`Preparing ${exportLabel} export...`);
      try {
        await runEditorExport({ exportPng, exportJpeg, exportLabel });
      } catch (err) {
        setStatus(`Export failed: ${err?.message || 'unknown error'}`);
      }
    }
  });

  watermarkToggle.addEventListener('change', async () => {
    await persistOperation({
      type: 'watermark',
      payload: { enabled: watermarkToggle.checked }
    });
    setStatus(watermarkToggle.checked ? 'Watermark enabled.' : 'Watermark disabled.');
  });

  canvas.addEventListener('mousedown', (event) => {
    if (activeTool === 'text') {
      return;
    }
    dragStart = basePointFromEvent(event);
    dragCurrent = dragStart;
  });

  canvas.addEventListener('mousemove', (event) => {
    if (!dragStart) {
      return;
    }
    dragCurrent = basePointFromEvent(event);
    const previewRect = normalizeRect(dragStart, dragCurrent, baseCanvas.width, baseCanvas.height);
    renderCanvas(previewRect);
  });

  canvas.addEventListener('mouseup', async (event) => {
    if (activeTool === 'text') {
      openTextComposer(basePointFromEvent(event));
      return;
    }
    if (!dragStart) {
      return;
    }
    const end = basePointFromEvent(event);
    const rect = normalizeRect(dragStart, end, baseCanvas.width, baseCanvas.height);
    dragStart = null;
    dragCurrent = null;

    if (activeTool === 'crop') {
      await persistOperation({ type: 'crop', payload: rect });
      setStatus('Crop applied.');
      return;
    }
    if (activeTool === 'highlight') {
      await persistOperation({ type: 'highlight', payload: rect });
      setStatus('Highlight added.');
      return;
    }
    if (activeTool === 'blur') {
      await persistOperation({ type: 'blur', payload: rect });
      setStatus('Blur applied.');
    }
  });

  window.addEventListener('keydown', (event) => {
    const activeTag = document.activeElement?.tagName?.toLowerCase();
    const editingText = activeTag === 'textarea' || activeTag === 'input' || document.activeElement?.isContentEditable;
    if (editingText) {
      return;
    }
    if (event.key === 'Escape') {
      dragStart = null;
      dragCurrent = null;
      closeTextComposer();
      renderCanvas();
      return;
    }
    if (event.key.toLowerCase() === 'c') setActiveTool('crop');
    if (event.key.toLowerCase() === 'b') setActiveTool('blur');
    if (event.key.toLowerCase() === 'h') setActiveTool('highlight');
    if (event.key.toLowerCase() === 't') setActiveTool('text');
  });

  textInput.addEventListener('keydown', async (event) => {
    if (event.key === 'Escape') {
      closeTextComposer();
      renderCanvas();
      event.preventDefault();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      await submitTextComposer();
      event.preventDefault();
    }
  });

  textSizeInput.addEventListener('input', () => {
    textFontSize = Math.max(10, Math.min(72, Number(textSizeInput.value || TEXT_STYLE_DEFAULTS.fontSize)));
    textSizeValue.textContent = `${textFontSize}px`;
  });

  canvasWrap.addEventListener('scroll', () => {
    if (textAnchor && textComposer.style.display !== 'none') {
      placeTextComposer(textAnchor);
    }
  });

  window.addEventListener('beforeunload', () => {
    cleanupTheme?.();
    cleanupUiPrefs?.();
    cleanupSettingsSync?.();
  }, { once: true });
}

boot().catch((error) => {
  document.body.innerHTML = `<p style="padding:16px;color:white">${escapeHTML(error.message)}</p>`;
});
