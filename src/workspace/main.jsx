import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/main.css';
import SidePanelApp from '../sidepanel/App.jsx';
import {
  applyThemeToDocument,
  getSystemPrefersDark,
  initializeDocumentTheme,
  resolveEffectiveTheme
} from '../shared/theme.js';
import { applyUiPreferencesToDocument, initializeUiPreferences } from '../shared/ui-preferences.js';

applyThemeToDocument(resolveEffectiveTheme('system', getSystemPrefersDark()));
initializeDocumentTheme().catch(() => undefined);
applyUiPreferencesToDocument();
initializeUiPreferences().catch(() => undefined);

function getSessionId() {
  try {
    return new URLSearchParams(window.location.search).get('session');
  } catch {
    return null;
  }
}

class WorkspaceErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
    this.handleRetry = this.handleRetry.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[WorkspaceEntryError]', {
      entry: 'workspace',
      sessionId: getSessionId(),
      message: error?.message || 'Unknown render failure',
      componentStack: info?.componentStack || ''
    });
  }

  handleRetry() {
    window.location.reload();
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }
    const message = this.state.error?.message || 'Workspace render failed.';
    return (
      <div className="sp-root" style={{ alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
        <div style={{
          maxWidth: '640px',
          width: '100%',
          border: '1px solid var(--oled-border)',
          borderRadius: '12px',
          background: 'rgba(255,255,255,0.03)',
          padding: '20px'
        }}>
          <h1 style={{ margin: '0 0 8px', fontSize: '18px', color: 'var(--oled-text)' }}>Workspace failed to load</h1>
          <p style={{ margin: '0 0 12px', color: 'var(--oled-text-muted)', fontSize: '13px' }}>
            A runtime error interrupted the workspace render. You can retry now, and inspect console logs for details.
          </p>
          <pre style={{
            margin: '0 0 12px',
            padding: '10px',
            borderRadius: '8px',
            background: 'var(--oled-surface)',
            color: 'var(--oled-text-muted)',
            overflow: 'auto',
            fontSize: '12px'
          }}>
            {message}
          </pre>
          <button
            type="button"
            className="sp-menu-btn sp-menu-btn--primary"
            onClick={this.handleRetry}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }
}

export function renderWorkspace() {
  return (
    <React.StrictMode>
      <WorkspaceErrorBoundary>
        <SidePanelApp />
      </WorkspaceErrorBoundary>
    </React.StrictMode>
  );
}

export function mountWorkspace(rootElement, createRootImpl = createRoot) {
  if (!rootElement) {
    throw new Error('Missing #app root element for workspace.');
  }
  const root = createRootImpl(rootElement);
  root.render(renderWorkspace());
  return root;
}

try {
  if (typeof document !== 'undefined') {
    mountWorkspace(document.getElementById('app'));
  }
} catch (error) {
  console.error('[WorkspaceBootstrapError]', {
    entry: 'workspace',
    sessionId: getSessionId(),
    message: error?.message || 'Unknown bootstrap failure'
  });
}

export { WorkspaceErrorBoundary };
