import '../styles/main.css';
import { createRoot } from 'react-dom/client';
import WelcomeApp from './WelcomeApp.jsx';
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

const root = createRoot(document.getElementById('app'));
root.render(<WelcomeApp />);
