import { useEffect, useMemo, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { MESSAGE_TYPES, STORAGE_KEYS } from '../shared/constants.js';
import BrandMark from '../shared/BrandMark.jsx';
import { BRAND_NAME, BRAND_SUPPORT_URL } from '../shared/brand.js';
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
import { composeCaptureToCanvas } from '../shared/capture-compositor.js';
import { canCaptureContext, formatCaptureSummary, latestCaptureFromHistory } from '../popup/launcher-state.js';

/* ── SVG Icon atoms ─────────────────────────────────────────────────────── */
function IconCamera() {
  return <IconGlyph name="camera" size={16} />;
}

function IconGrid() {
  return <IconGlyph name="grid" size={16} />;
}

function IconSidebar() {
  return <IconGlyph name="sidebar" size={16} />;
}

function IconEdit() {
  return <IconGlyph name="edit" size={16} />;
}

function IconGlobe() {
  return <IconGlyph name="globe" size={14} />;
}

function IconDownload() {
  return <IconGlyph name="download" size={14} />;
}

function IconTrash() {
  return <IconGlyph name="trash" size={14} />;
}

function IconClipboard() {
  return <IconGlyph name="clipboard" size={14} />;
}

function IconRefresh() {
  return <IconGlyph name="refresh" size={14} />;
}

function IconCoffee() {
  return <IconGlyph name="coffee" size={14} />;
}

/* ── Export Utilities ────────────────────────────────────────────────────── */
function canvasToBlob(canvas, type = 'image/png') {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas export failed'));
    }, type, type === 'image/jpeg' ? 0.92 : 1.0);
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

/**
 * Stitches capture chunks into a single canvas element.
 * Used for both export and clipboard copy.
 */
async function buildStitchedCanvas(result) {
  return composeCaptureToCanvas(result);
}

/**
 * Copies a canvas as a PNG to the system clipboard.
 * Silently fails on browsers/contexts that block clipboard access.
 */
async function copyCanvasToClipboard(canvas) {
  try {
    const blob = await canvasToBlob(canvas, 'image/png');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

/* ── Progress bar ────────────────────────────────────────────────────────── */
function ProgressBar({ progress, visible }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Capture progress"
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '3px',
        background: 'rgba(255,255,255,0.07)',
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.3s ease',
        overflow: 'hidden',
        borderRadius: '0 0 12px 12px'
      }}
    >
      <div
        style={{
          height: '100%',
          width: `${progress}%`,
          background: 'linear-gradient(90deg, #1a9fff, #7c3aed)',
          transition: 'width 0.4s cubic-bezier(0.2,0,0,1)',
          borderRadius: '0 2px 2px 0'
        }}
      />
    </div>
  );
}

/* ── Menu action button ──────────────────────────────────────────────────── */
function MenuAction({ icon, label, sublabel, onClick, disabled, accent }) {
  return (
    <button
      type="button"
      className="popup-menu-action focus-ring-oled"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      style={accent ? { '--accent': accent } : {}}
    >
      <span className="popup-menu-action-icon">{icon}</span>
      <span className="popup-menu-action-text">
        <span className="popup-menu-action-label">{label}</span>
        {sublabel && <span className="popup-menu-action-sublabel">{sublabel}</span>}
      </span>
    </button>
  );
}

/* ── Toast notification ──────────────────────────────────────────────────── */
function Toast({ message, visible }) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      style={{
        position: 'absolute',
        top: '56px',
        left: '50%',
        transform: `translateX(-50%) translateY(${visible ? '0' : '-8px'})`,
        background: 'rgba(26,159,255,0.95)',
        color: '#fff',
        fontSize: '12px',
        fontWeight: 600,
        padding: '6px 14px',
        borderRadius: '20px',
        whiteSpace: 'nowrap',
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.25s ease, transform 0.25s ease',
        pointerEvents: 'none',
        zIndex: 100,
        backdropFilter: 'blur(6px)'
      }}
    >
      {message}
    </div>
  );
}

/* ── Main component ──────────────────────────────────────────────────────── */
export default function LauncherApp({ surface = 'popup' } = {}) {
  const [status, setStatus] = useState('Syncing…');
  const [context, setContext] = useState(null);
  const [captureHistory, setCaptureHistory] = useState([]);
  const [isBusy, setIsBusy] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturePhase, setCapturePhase] = useState('');
  const [toast, setToast] = useState({ message: '', visible: false });
  const [themeMode, setThemeMode] = useState('system');
  const [exportPrefs, setExportPrefs] = useState({ preferred: 'png', jpegQuality: 0.92, pdfPaperSize: 'us-letter-portrait' });

  const recent = useMemo(() => latestCaptureFromHistory(captureHistory), [captureHistory]);
  const captureAllowed = canCaptureContext(context);
  const canOpenEditor = Boolean(recent?.sessionId && recent?.available !== false);
  const themeMeta = useMemo(() => getThemeCycleA11y(themeMode), [themeMode]);
  const themeIcon = useMemo(() => getThemeModeIcon(themeMode), [themeMode]);

  function showToast(message, durationMs = 2200) {
    setToast({ message, visible: true });
    setTimeout(() => setToast({ message: '', visible: false }), durationMs);
  }

  async function hydrate() {
    setIsBusy(true);
    setStatus('Syncing…');
    try {
      const [ctx, capture] = await Promise.all([
        runtimeClient.getContext({}),
        runtimeClient.getCaptureStatus({})
      ]);
      setContext(ctx);
      setCaptureHistory(Array.isArray(capture.history) ? capture.history : []);
      setStatus('Ready');
    } catch (error) {
      setStatus(error.message || 'Load failed');
    } finally {
      setIsBusy(false);
    }
  }

  async function openWorkspaceSidePanel() {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!activeTab?.windowId) throw new Error('No active window.');
    await chrome.sidePanel.open({ windowId: activeTab.windowId });
  }

  async function openWorkspaceTab(sessionId) {
    const base = chrome.runtime.getURL('workspace.html');
    const url = sessionId ? `${base}?session=${encodeURIComponent(sessionId)}` : base;
    try {
      return await chrome.tabs.create({ url });
    } catch (error) {
      const reason = error?.message || 'unknown error';
      throw new Error(`Workspace failed to open. Check console and retry. (${reason})`);
    }
  }

  /**
   * Starts a new capture. If an existing capture is present, prompts the user
   * to confirm before discarding it.
   */
  async function doCapture() {
    // Only prompt when there is a live capture that would actually be replaced.
    if (recent?.sessionId && recent?.available !== false) {
      const confirmed = window.confirm(
        'A capture already exists. Starting a new capture will replace it.\n\nContinue?'
      );
      if (!confirmed) return;
    }

    setIsCapturing(true);
    setCaptureProgress(0);
    setCapturePhase('Initializing…');
    try {
      const started = await runtimeClient.startScrollCapture({});
      setCaptureProgress(100);
      setCapturePhase('Complete!');
      setStatus(`✓ ${started.frameCount} frames captured`);

      // Copy captured image to clipboard immediately after capture
      try {
        const result = await runtimeClient.getCaptureResult({ sessionId: started.sessionId });
        if (result?.chunks?.length) {
          const canvas = await buildStitchedCanvas(result);
          const copied = await copyCanvasToClipboard(canvas);
          if (copied) showToast('📋 Copied to clipboard!');
        }
      } catch {
        // Clipboard copy is best-effort; ignoring errors
      }

      await hydrate();
    } catch (error) {
      setCapturePhase('');
      setStatus(error.message || 'Capture failed');
    } finally {
      setTimeout(() => {
        setIsCapturing(false);
        setCaptureProgress(0);
        setCapturePhase('');
      }, 1200);
    }
  }

  /**
   * Discards the current capture by deleting it from session state.
   */
  async function discardCapture() {
    if (!recent?.sessionId) return;
    const confirmed = window.confirm('Discard this capture? This cannot be undone.');
    if (!confirmed) return;
    setIsBusy(true);
    try {
      await runtimeClient.deleteCapture({ sessionId: recent.sessionId });
      await hydrate();
      setStatus('Capture discarded.');
    } catch (err) {
      setStatus(err.message || 'Discard failed.');
    } finally {
      setIsBusy(false);
    }
  }

  async function quickExport(format) {
    if (!recent?.sessionId) return;
    setIsBusy(true);
    setStatus(`Exporting ${format.toUpperCase()}...`);
    try {
      const result = await runtimeClient.getCaptureResult({ sessionId: recent.sessionId });
      if (!result || !result.chunks || !result.chunks.length) {
        throw new Error('Capture data unavailable (memory may have expired)');
      }

      const canvas = await buildStitchedCanvas(result);

      let baseName = 'capture';
      try {
        baseName = recent.url ? new URL(recent.url).hostname || 'capture' : 'capture';
      } catch {
        baseName = 'capture';
      }
      const safeName = `sitesnap-${baseName}-${recent.startedAt || Date.now()}`;

      if (format === 'png' || format === 'jpeg') {
        const options = getCanvasExportOptions(format, exportPrefs.jpegQuality);
        const blob = await new Promise((resolve, reject) => {
          canvas.toBlob((nextBlob) => {
            if (nextBlob) resolve(nextBlob);
            else reject(new Error('Canvas export failed'));
          }, options.mimeType, options.quality);
        });
        await downloadBlobViaBackground(blob, `${safeName}${options.extension}`);
      } else if (format === 'pdf') {
        const blob = await buildPdfFromCanvas(canvas, exportPrefs.pdfPaperSize);
        await downloadBlobViaBackground(blob, `${safeName}.pdf`);
      }
      setStatus(`${format.toUpperCase()} Downloaded`);
    } catch (err) {
      setStatus(`Export failed: ${err.message}`);
    } finally {
      setIsBusy(false);
    }
  }

  useEffect(() => { hydrate(); }, []);

  useEffect(() => {
    const listener = (message) => {
      if (message?.type !== MESSAGE_TYPES.CAPTURE_PROGRESS) return;
      const p = message.payload || {};
      const pct = Number(p.progress || 0);
      setCaptureProgress(pct);
      if (p.status === 'running') setCapturePhase(`Capturing chunk ${pct}%`);
      else if (p.status === 'retrying') setCapturePhase('Retrying…');
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    getStoredThemeMode().then((mode) => setThemeMode(mode)).catch(() => undefined);
    return subscribeThemeMode((mode) => setThemeMode(mode));
  }, []);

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
    const listener = (changes, areaName) => {
      if (areaName !== 'session') return;
      if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEYS.CAPTURE_STATE)) return;
      hydrate().catch(() => undefined);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  const tabTitle = context?.title || 'No active tab';
  const tabHost = context?.hostname || '';
  const captureLabel = recent ? formatCaptureSummary(recent) : 'No recent captures';
  const launcherRoot = (
    <div className="popup-root" style={{ position: 'relative' }}>
      {/* Toast notification */}
      <Toast message={toast.message} visible={toast.visible} />

      {/* App Bar */}
      <header className="popup-app-bar">
        <div className="popup-app-bar-brand">
          <BrandMark size={18} gradientId="popupBrandGrad" />
          <span className="popup-app-bar-title">{BRAND_NAME}</span>
        </div>
        <div className="popup-app-bar-actions">
          <button
            type="button"
            className="popup-app-bar-refresh focus-ring-oled"
            onClick={async () => {
              const nextMode = cycleThemeMode(themeMode);
              await persistThemeMode(nextMode);
            }}
            aria-label={themeMeta.label}
            title={themeMeta.title}
          >
            <IconGlyph name={themeIcon} size={14} />
          </button>
          <button
            type="button"
            className="popup-app-bar-refresh focus-ring-oled"
            onClick={() => openSettingsPage().catch((error) => setStatus(error.message || 'Unable to open settings.'))}
            aria-label="Open settings"
            title="Open settings"
          >
            <IconGlyph name="settings" size={14} />
          </button>
          <a
            href={BRAND_SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="support-cta support-cta--compact focus-ring-oled"
            aria-label="Buy me a coffee"
            title="Support SiteSnap"
          >
            <IconCoffee />
            <span className="support-cta-label">Buy me a coffee</span>
          </a>
          <button
            type="button"
            className="popup-app-bar-refresh focus-ring-oled"
            onClick={hydrate}
            disabled={isBusy}
            aria-label="Refresh status"
            title="Refresh status"
          >
            <IconRefresh />
          </button>
        </div>
      </header>

      {/* Tab Context */}
      <div className="popup-context-strip">
        <IconGlobe />
        <span className="popup-context-host">{tabHost || 'Unknown page'}</span>
        <span className="popup-context-title">{tabTitle}</span>
      </div>

      {/* Capture Progress Banner */}
      {isCapturing && (
        <div className="popup-capture-banner" role="status" aria-live="polite">
          <div className="popup-capture-banner-track">
            <div
              className="popup-capture-banner-fill"
              style={{ width: `${captureProgress}%` }}
            />
          </div>
          <span className="popup-capture-banner-label">{capturePhase || `${captureProgress}%`}</span>
        </div>
      )}

      {/* Primary Actions: Menu Bar */}
      <nav className="popup-menu-bar" aria-label="Main actions">
        <MenuAction
          icon={<IconCamera />}
          label={recent ? 'New Capture' : 'Capture Page'}
          sublabel="Full-page screenshot"
          onClick={doCapture}
          disabled={isBusy || !captureAllowed || isCapturing}
          accent="#1a9fff"
        />
        <MenuAction
          icon={<IconSidebar />}
          label="Side Panel"
          sublabel="Open workspace panel"
          onClick={async () => {
            try { await openWorkspaceSidePanel(); } catch (e) { setStatus(e.message); }
          }}
          disabled={isBusy}
        />
        <MenuAction
          icon={<IconGrid />}
          label="Workspace"
          sublabel="Full editor tab"
          onClick={async () => {
            setStatus('Opening workspace…');
            try {
              await openWorkspaceTab();
              setStatus('Workspace opened.');
            } catch (e) {
              setStatus(e.message || 'Workspace failed to open.');
            }
          }}
          disabled={isBusy}
        />
        <MenuAction
          icon={<IconEdit />}
          label="Open Editor"
          sublabel={canOpenEditor ? 'Latest capture' : 'Capture first'}
          onClick={async () => {
                if (!recent?.sessionId || recent?.available === false) { setStatus('No capture available.'); return; }
                try { await runtimeClient.openEditor({ sessionId: recent.sessionId }); } catch (e) { setStatus(e.message); }
              }}
          disabled={isBusy || !canOpenEditor}
        />
      </nav>

      {/* Divider */}
      <div className="popup-divider" />

      {/* Recent Capture Card */}
      <section className="popup-recent" aria-label="Recent capture">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <p className="popup-recent-label" style={{ margin: 0 }}>Recent Capture</p>
          {canOpenEditor && (
            <button
              type="button"
              className="focus-ring-oled"
              onClick={discardCapture}
              disabled={isBusy}
              title="Discard this capture"
              aria-label="Discard current capture"
              style={{
                background: 'none',
                border: '1px solid rgba(255,70,70,0.35)',
                borderRadius: '6px',
                color: 'rgba(255,100,100,0.85)',
                cursor: 'pointer',
                padding: '3px 7px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '11px',
                fontWeight: 500,
                flexShrink: 0,
                transition: 'background 0.15s, border-color 0.15s'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,70,70,0.12)';
                e.currentTarget.style.borderColor = 'rgba(255,70,70,0.7)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'none';
                e.currentTarget.style.borderColor = 'rgba(255,70,70,0.35)';
              }}
            >
              <IconTrash /> Discard
            </button>
          )}
        </div>
        <p className="popup-recent-value">{captureLabel}</p>
        {canOpenEditor && (
          <div className="popup-recent-actions">
            <button
              type="button"
              className="popup-recent-open focus-ring-oled"
              onClick={async () => {
                setStatus('Opening workspace…');
                try {
                  await openWorkspaceTab(recent.sessionId);
                  setStatus('Workspace opened.');
                } catch (e) {
                  setStatus(e.message || 'Workspace failed to open.');
                }
              }}
              disabled={isBusy}
            >
              Open in Workspace →
            </button>
            <div className="popup-recent-quick-exports">
              <button
                type="button"
                className="popup-quick-export-btn focus-ring-oled"
                onClick={() => quickExport('png')}
                disabled={isBusy}
                title="Save PNG"
              >
                <IconDownload /> PNG
              </button>
              <button
                type="button"
                className="popup-quick-export-btn focus-ring-oled"
                onClick={() => quickExport('jpeg')}
                disabled={isBusy}
                title={`Save JPEG (${Math.round(clampJpegQuality(exportPrefs.jpegQuality) * 100)}% quality)`}
              >
                <IconDownload /> JPEG
              </button>
              <button
                type="button"
                className="popup-quick-export-btn focus-ring-oled"
                onClick={() => quickExport('pdf')}
                disabled={isBusy}
                title="Save PDF"
              >
                <IconDownload /> PDF
              </button>
              <button
                type="button"
                className="popup-quick-export-btn focus-ring-oled"
                onClick={async () => {
                  try {
                    const result = await runtimeClient.getCaptureResult({ sessionId: recent.sessionId });
                    const canvas = await buildStitchedCanvas(result);
                    const copied = await copyCanvasToClipboard(canvas);
                    showToast(copied ? '📋 Copied to clipboard!' : 'Clipboard write blocked by browser.');
                  } catch (err) {
                    setStatus(`Clipboard: ${err.message}`);
                  }
                }}
                disabled={isBusy}
                title="Copy PNG to clipboard"
              >
                <IconClipboard /> Copy
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Status Bar */}
      <footer className="popup-status-bar">
        {!captureAllowed && (
          <span className="popup-status-warn">⚠ Switch to a regular web page to capture</span>
        )}
        {captureAllowed && (
          <span className="popup-status-text">{status}</span>
        )}
      </footer>
    </div>
  );

  if (surface === 'sidepanel') {
    return (
      <div className="sidepanel-launcher-shell">
        <div className="sidepanel-launcher-card">
          {launcherRoot}
        </div>
      </div>
    );
  }

  return launcherRoot;
}
