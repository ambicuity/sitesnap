import React from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/main.css';
import SettingsApp from './SettingsApp.jsx';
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

createRoot(document.getElementById('app')).render(
  <React.StrictMode>
    <SettingsApp />
  </React.StrictMode>
);
