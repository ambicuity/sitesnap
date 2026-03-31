import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/main.css';
import LauncherApp from '../launcher/LauncherApp.jsx';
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

export function renderSidepanel() {
  return (
    <React.StrictMode>
      <LauncherApp surface="sidepanel" />
    </React.StrictMode>
  );
}

export function mountSidepanel(rootElement, createRootImpl = createRoot) {
  if (!rootElement) {
    throw new Error('Missing #app root element for sidepanel.');
  }
  const root = createRootImpl(rootElement);
  root.render(renderSidepanel());
  return root;
}

if (typeof document !== 'undefined') {
  mountSidepanel(document.getElementById('app'));
}
