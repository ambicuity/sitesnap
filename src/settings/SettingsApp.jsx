import { useEffect, useMemo, useState } from 'react';
import BrandMark from '../shared/BrandMark.jsx';
import { BRAND_NAME, BRAND_SUPPORT_URL } from '../shared/brand.js';
import { runtimeClient } from '../shared/runtime.js';
import { IconGlyph } from '../shared/ui-icons.jsx';
import { STORAGE_KEYS } from '../shared/constants.js';
import { EXPORT_FORMATS, clampJpegQuality, normalizeExportFormat } from '../shared/export-formats.js';
import { createDefaultSettings, normalizeSettings } from '../shared/settings.js';

const TABS = Object.freeze([
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'guide', label: 'How It Works', icon: 'book' },
  { id: 'about', label: 'About', icon: 'info-circle' }
]);

function sanitizeDownloadDirectory(value) {
  return String(value || '')
    .replace(/[^a-z0-9/_-]+/gi, '')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

export default function SettingsApp() {
  const [activeTab, setActiveTab] = useState('general');
  const [status, setStatus] = useState('Loading settings…');
  const [settings, setSettings] = useState(createDefaultSettings());
  const [saving, setSaving] = useState(false);
  const [permissionState, setPermissionState] = useState({ downloads: false, iframes: false });
  const [uiScaleDraft, setUiScaleDraft] = useState(100);
  const [jpegQualityDraft, setJpegQualityDraft] = useState(92);
  const tabMeta = useMemo(() => TABS.find((tab) => tab.id === activeTab) || TABS[0], [activeTab]);

  useEffect(() => {
    chrome.storage.local.get(STORAGE_KEYS.USER_SETTINGS)
      .then((stored) => {
        const persisted = stored?.[STORAGE_KEYS.USER_SETTINGS] || {};
        setSettings(normalizeSettings(persisted));
        setStatus('Settings loaded.');
      })
      .catch((error) => setStatus(error.message || 'Failed to load settings.'));
  }, []);

  useEffect(() => {
    Promise.all([
      chrome.permissions?.contains?.({ permissions: ['downloads'] }),
      chrome.permissions?.contains?.({ origins: ['https://*/*'] }),
      chrome.permissions?.contains?.({ origins: ['http://*/*'] })
    ]).then(([downloads, httpsAccess, httpAccess]) => {
      setPermissionState({ downloads: Boolean(downloads), iframes: Boolean(httpsAccess || httpAccess) });
    }).catch(() => {
      setPermissionState({ downloads: false, iframes: false });
    });
  }, []);

  async function savePatch(patch) {
    setSaving(true);
    try {
      const next = await runtimeClient.updateSettings({ patch });
      setSettings(normalizeSettings(next));
      setStatus('Saved.');
    } catch (error) {
      setStatus(error.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    setUiScaleDraft(Number(settings.ui?.scalePercent || 100));
    setJpegQualityDraft(Math.round(clampJpegQuality(settings.capture?.jpegQuality) * 100));
  }, [settings.ui?.scalePercent, settings.capture?.jpegQuality]);

  async function commitUiScale() {
    const next = Math.max(85, Math.min(120, Number(uiScaleDraft || 100)));
    const current = Number(settings.ui?.scalePercent || 100);
    if (next === current) return;
    await savePatch({ ui: { scalePercent: next } });
  }

  async function commitJpegQuality() {
    const nextPercent = Math.max(50, Math.min(100, Number(jpegQualityDraft || 92)));
    const next = nextPercent / 100;
    const current = clampJpegQuality(settings.capture?.jpegQuality);
    if (Math.abs(next - current) < 0.0001) return;
    await savePatch({ capture: { jpegQuality: next } });
  }

  const contactSubject = 'SiteSnap: issue report / feedback';
  const contactBody = [
    'Hi SiteSnap team,',
    '',
    'I want to report an issue / share feedback:',
    '',
    '- Site URL:',
    '- Browser and version:',
    '- Expected behavior:',
    '- Actual behavior:',
    '- Repro steps:',
    '',
    'Thanks!'
  ].join('\n');
  const contactHref = `mailto:contact@riteshrana.engineer?subject=${encodeURIComponent(contactSubject)}&body=${encodeURIComponent(contactBody)}`;
  const activeImageFormat = normalizeExportFormat(settings.capture?.imageFormat, { allowPdf: true, fallback: 'png' });

  return (
    <div className="settings-root">
      <header className="settings-header">
        <div className="settings-brand">
          <BrandMark size={18} gradientId="settingsBrandGrad" />
          <span className="settings-brand-name">{BRAND_NAME} Settings</span>
        </div>
        <a href={BRAND_SUPPORT_URL} target="_blank" rel="noopener noreferrer" className="support-cta focus-ring-oled">
          <IconGlyph name="coffee" size={14} />
          <span className="support-cta-label">Buy me a coffee</span>
        </a>
      </header>

      <div className="settings-layout">
        <aside className="settings-tabs" aria-label="Settings tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`settings-tab focus-ring-oled ${activeTab === tab.id ? 'settings-tab--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
            >
              <IconGlyph name={tab.icon} size={16} />
              <span>{tab.label}</span>
            </button>
          ))}
        </aside>

        <main className="settings-panel">
          <h1 className="settings-title">{tabMeta.label}</h1>

          {activeTab === 'general' && (
            <section className="settings-section">
              <label className="settings-field">
                Theme mode
                <select className="sp-select" value={settings.themeMode} onChange={(e) => savePatch({ themeMode: e.target.value })} disabled={saving}>
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label className="settings-field">
                UI density
                <select className="sp-select" value={settings.ui?.density || 'auto'} onChange={(e) => savePatch({ ui: { density: e.target.value } })} disabled={saving}>
                  <option value="auto">Auto</option>
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </select>
              </label>

              <label className="settings-field">
                UI scale ({uiScaleDraft}%)
                <input
                  type="range"
                  min="85"
                  max="120"
                  step="1"
                  className="sp-range"
                  value={uiScaleDraft}
                  onChange={(e) => setUiScaleDraft(Number(e.target.value) || 100)}
                  onPointerUp={commitUiScale}
                  onMouseUp={commitUiScale}
                  onTouchEnd={commitUiScale}
                  onBlur={commitUiScale}
                  disabled={saving}
                />
              </label>

              <label className="settings-field">
                Capture image format
                <select
                  className="sp-select"
                  value={activeImageFormat}
                  onChange={(e) => {
                    const nextFormat = normalizeExportFormat(e.target.value, { allowPdf: true, fallback: 'png' });
                    savePatch({ capture: { imageFormat: nextFormat }, exportDefaults: { format: nextFormat } });
                  }}
                  disabled={saving}
                >
                  {EXPORT_FORMATS.map((format) => (
                    <option key={format} value={format}>{format.toUpperCase()}</option>
                  ))}
                </select>
                <span className="settings-help">PNG is lossless for exact fidelity, JPEG is lighter for sharing, and PDF is ideal for printable multi-page exports.</span>
              </label>

              <label className="settings-field">
                JPEG quality ({jpegQualityDraft}%)
                <input
                  type="range"
                  min="50"
                  max="100"
                  step="1"
                  className="sp-range"
                  value={jpegQualityDraft}
                  onChange={(e) => setJpegQualityDraft(Number(e.target.value) || 92)}
                  onPointerUp={commitJpegQuality}
                  onMouseUp={commitJpegQuality}
                  onTouchEnd={commitJpegQuality}
                  onBlur={commitJpegQuality}
                  disabled={saving}
                />
                <span className="settings-help">Used when exporting JPEG from popup, workspace/sidepanel, and editor.</span>
              </label>

              <label className="settings-field">
                PDF paper size
                <select className="sp-select" value={settings.capture?.pdfPaperSize || 'us-letter-portrait'} onChange={(e) => savePatch({ capture: { pdfPaperSize: e.target.value } })} disabled={saving}>
                  <option value="us-letter-portrait">US letter portrait</option>
                  <option value="us-letter-landscape">US letter landscape</option>
                  <option value="a4-portrait">A4 portrait</option>
                  <option value="a4-landscape">A4 landscape</option>
                </select>
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={settings.capture?.smartPageSplitting !== false} onChange={(e) => savePatch({ capture: { smartPageSplitting: e.target.checked } })} disabled={saving} />
                Smart page splitting
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={settings.capture?.includeUrlDateOnExport === true} onChange={(e) => savePatch({ capture: { includeUrlDateOnExport: e.target.checked } })} disabled={saving} />
                Add URL and date/time on export
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={settings.exportDefaults?.watermarkEnabled !== false} onChange={(e) => savePatch({ exportDefaults: { watermarkEnabled: e.target.checked } })} disabled={saving} />
                Enable watermark by default
              </label>

              <label className="settings-field">
                Download directory
                <input
                  type="text"
                  className="sp-form-input"
                  value={settings.download?.directory || ''}
                  placeholder="sitesnap"
                  onChange={(e) => savePatch({ download: { directory: sanitizeDownloadDirectory(e.target.value) } })}
                  disabled={saving}
                />
                <span className="settings-help">Default is automatic save to <code>Downloads/sitesnap</code>. You can set any Downloads subfolder (for example: <code>reports/sitesnap</code>).</span>
                <span className="settings-help">Manual folder/file choosing is only used when Save As is enabled below.</span>
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={settings.download?.saveAs === true} onChange={(e) => savePatch({ download: { saveAs: e.target.checked } })} disabled={saving} />
                Save As dialog (choose folder/file name each export)
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={settings.download?.autoDownload === true} onChange={(e) => savePatch({ download: { autoDownload: e.target.checked } })} disabled={saving} />
                Auto-download files
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={settings.clipboard?.fitToGoogleDocsLimits !== false} onChange={(e) => savePatch({ clipboard: { fitToGoogleDocsLimits: e.target.checked } })} disabled={saving} />
                Fit copied images to Google Docs limits
              </label>

              <label className="settings-field settings-field--checkbox">
                <input type="checkbox" checked={Boolean(settings.persistHistory)} onChange={(e) => savePatch({ persistHistory: e.target.checked })} disabled={saving} />
                Persist capture history
              </label>

              <div className="settings-field">
                <strong>Permissions</strong>
                <span className="settings-help"><strong>Downloads permission:</strong> {permissionState.downloads ? 'Granted' : 'Not granted'} — required for download buttons and auto-download.</span>
                <span className="settings-help"><strong>Site access:</strong> {permissionState.iframes ? 'Granted for one or more sites' : 'Not granted yet'} — host access is requested per site when capture starts.</span>
              </div>
            </section>
          )}

          {activeTab === 'guide' && (
            <section className="settings-section settings-copy">
              <h2>1. Basic quick start</h2>
              <p>Open SiteSnap from the toolbar and start a full-page capture. After capture completes, continue in Workspace/Sidepanel for live markup, or open Editor for dedicated annotation and export.</p>
              <h2>2. Capture pipeline details</h2>
              <p>The extension detects the best scroll target, captures viewport frames with overlap, then stitches them into one aligned result. Adaptive planning helps maintain continuity on long and complex pages while preserving fidelity.</p>
              <h2>3. Editing workflow</h2>
              <p>SiteSnap includes capture controls, annotation tools (crop, blur, highlight, text, lasso, shape, signature), undo/redo history, watermark toggles, and export actions. The same capture session can be opened from popup, workspace tab, and sidepanel.</p>
              <h2>4. Export and download behavior</h2>
              <p>PNG keeps pixel-perfect quality, JPEG reduces file size for sharing, and PDF supports printable multi-page output. Preferred format, JPEG quality, watermark behavior, URL/date metadata, and download options are applied from your General settings.</p>
              <h2>5. Troubleshooting and constraints</h2>
              <p>Some websites with heavy dynamic rendering, animated sticky layers, virtual scrolling, or aggressive anti-capture behavior can still produce imperfect seams. We are actively improving capture reliability for these sites. If you hit a bug, report it with URL, browser version, and reproducible steps so fixes can be shipped quickly.</p>
              <h2>6. Advanced troubleshooting checklist</h2>
              <p>Restricted pages (browser internals, extension pages) cannot be captured. If downloads do not trigger, verify Downloads permission. If Save As prompts conflict with browser settings, keep only one source of download prompting enabled.</p>
            </section>
          )}

          {activeTab === 'about' && (
            <section className="settings-section settings-copy">
              <h2>How SiteSnap came to life</h2>
              <p>SiteSnap was built to make full-page capture and professional markup dependable at real-world scale: long documents, complex layouts, and fast iteration without leaving the browser.</p>
              <h2>Creator</h2>
              <p><strong>Name:</strong> Ritesh Rana</p>
              <p><strong>Contact:</strong> <a href={contactHref}>contact@riteshrana.engineer</a></p>
              <p><strong>Features and issues:</strong> <a href="https://github.com/ambicuity/sitesnap" target="_blank" rel="noopener noreferrer">https://github.com/ambicuity/sitesnap</a></p>
              <h2>Chrome extension essentials</h2>
              <p>SiteSnap uses only the permissions necessary for capture, sidepanel flow, downloads, and saved preferences. Capture data remains local to your browser session unless you intentionally export/share it.</p>
              <p><a href={BRAND_SUPPORT_URL} target="_blank" rel="noopener noreferrer">Support SiteSnap on Buy Me a Coffee</a></p>
            </section>
          )}
        </main>
      </div>

      <footer className="settings-footer">{status}</footer>
    </div>
  );
}
