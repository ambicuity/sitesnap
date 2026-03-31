import { useEffect, useState } from 'react';
import BrandMark from '../shared/BrandMark.jsx';
import { BRAND_FOOTER_COPY, BRAND_NAME, BRAND_SUPPORT_URL } from '../shared/brand.js';
import { IconGlyph } from '../shared/ui-icons.jsx';
import { openSettingsPage } from '../shared/navigation.js';
import {
  cycleThemeMode,
  getStoredThemeMode,
  getThemeCycleA11y,
  getThemeModeIcon,
  persistThemeMode,
  subscribeThemeMode
} from '../shared/theme.js';

const FEATURES = [
  {
    icon: 'camera',
    title: 'Full-Page Scroll Capture',
    description: 'Captures entire scrollable pages — including content below the fold — stitched into a single high-fidelity image. Fixed navbars, sticky headers, and lazy-loaded images are handled automatically.'
  },
  {
    icon: 'edit',
    title: 'Annotate & Edit',
    description: 'Draw, highlight, add text, blur sensitive areas, and apply adjustments — all within the built-in workspace. Export as PNG or smart multi-page PDF.'
  },
  {
    icon: 'shield',
    title: 'Privacy-First',
    description: 'Tracker blocking, no external analytics, and no cloud upload by default. Captures stay local to your browser session and are cleared when the session ends.'
  },
  {
    icon: 'sidebar',
    title: 'Side Panel Workspace',
    description: 'Open the workspace as a Chrome side panel to see your capture alongside any website. Full toolkit available without leaving the current tab.'
  },
  {
    icon: 'download',
    title: 'Flexible Export',
    description: 'Export to full-resolution PNG, or multi-page PDF with automatic content-aware page breaks. Filenames include the URL and timestamp for easy archiving.'
  },
  {
    icon: 'adjustments',
    title: 'AI-Enhanced Suggestions',
    description: 'Optional AI provider integration gives proactive workspace suggestions based on the page you are viewing. Fully opt-in with your own API key.'
  }
];

const STEPS = [
  { step: '1', text: 'Click the SiteSnap icon in the Chrome toolbar' },
  { step: '2', text: 'Press "Capture Page" to grab a full-page screenshot' },
  { step: '3', text: 'Open the Workspace to annotate, adjust, and export' }
];

export default function WelcomeApp() {
  const [captureClicked, setCaptureClicked] = useState(false);
  const [themeMode, setThemeMode] = useState('system');
  const themeMeta = getThemeCycleA11y(themeMode);
  const themeIcon = getThemeModeIcon(themeMode);

  useEffect(() => {
    getStoredThemeMode().then((mode) => setThemeMode(mode)).catch(() => undefined);
    return subscribeThemeMode((mode) => setThemeMode(mode));
  }, []);

  function openCurrentTab() {
    setCaptureClicked(true);
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, ([tab]) => {
      if (tab?.id) {
        chrome.runtime.sendMessage({
          type: 'START_SCROLL_CAPTURE',
          version: 1,
          payload: { tabId: tab.id }
        }).catch(() => undefined);
      }
    });
  }

  return (
    <div className="welcome-root">
      {/* Hero Section */}
      <header className="welcome-hero">
        <div className="welcome-hero-inner">
          <div className="welcome-logo-wrap">
            <span className="welcome-logo-icon"><BrandMark size={48} gradientId="welcomeBrandGrad" /></span>
            <span className="welcome-logo-text">{BRAND_NAME}</span>
            <button
              type="button"
              className="support-cta support-cta--welcome focus-ring-oled"
              onClick={async () => {
                const nextMode = cycleThemeMode(themeMode);
                await persistThemeMode(nextMode);
              }}
              title={themeMeta.title}
              aria-label={themeMeta.label}
            >
              <IconGlyph name={themeIcon} size={16} />
              <span className="support-cta-label">Theme</span>
            </button>
            <button
              type="button"
              className="support-cta support-cta--welcome focus-ring-oled"
              onClick={() => openSettingsPage().catch(() => undefined)}
              aria-label="Open settings"
              title="Open settings"
            >
              <IconGlyph name="settings" size={16} />
              <span className="support-cta-label">Settings</span>
            </button>
          </div>
          <h1 className="welcome-headline">
            Capture the whole web, exactly as it appears
          </h1>
          <p className="welcome-subheadline">
            Full-page screenshots, professional annotations, and smart PDF export — all in one privacy-first Chrome extension.
          </p>
          <div className="welcome-cta-row">
            <button
              type="button"
              className="btn-welcome-primary"
              onClick={openCurrentTab}
              disabled={captureClicked}
            >
              {captureClicked ? (
                <>
                  <span className="welcome-spinner" aria-hidden="true" />
                  Capturing…
                </>
              ) : (
                <>
                  <IconGlyph name="camera" size={18} />
                  Capture This Tab
                </>
              )}
            </button>
            <a
              href="popup.html"
              className="btn-welcome-secondary"
              onClick={(e) => {
                e.preventDefault();
                window.close();
              }}
            >
              Open Popup
            </a>
            <a
              href={BRAND_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="support-cta support-cta--welcome focus-ring-oled"
              aria-label="Buy me a coffee"
              title="Support SiteSnap"
            >
              <IconGlyph name="coffee" size={16} />
              <span className="support-cta-label">Buy me a coffee</span>
            </a>
          </div>
          <p className="welcome-shortcut">
            Quick capture: <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>
          </p>
        </div>
        <div className="welcome-hero-glow" aria-hidden="true" />
      </header>

      {/* Quick Start */}
      <section className="welcome-section">
        <div className="welcome-section-inner">
          <h2 className="welcome-section-title">Get started in 3 steps</h2>
          <ol className="welcome-steps">
            {STEPS.map(({ step, text }) => (
              <li key={step} className="welcome-step">
                <span className="welcome-step-num">{step}</span>
                <span className="welcome-step-text">{text}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Features Grid */}
      <section className="welcome-section welcome-features-section">
        <div className="welcome-section-inner">
          <h2 className="welcome-section-title">Everything you need</h2>
          <div className="welcome-features-grid">
            {FEATURES.map(({ icon, title, description }) => (
              <article key={title} className="welcome-feature-card">
                <div className="welcome-feature-icon" aria-hidden="true">
                  <IconGlyph name={icon} size={28} />
                </div>
                <h3 className="welcome-feature-title">{title}</h3>
                <p className="welcome-feature-desc">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="welcome-footer">
        <p>{BRAND_FOOTER_COPY}</p>
      </footer>
    </div>
  );
}
