import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        background: 'src/background/background.js',
        'capture-content': 'src/content/capture-content.js',
        editor: 'editor.html',
        popup: 'popup.html',
        settings: 'settings.html',
        sidepanel: 'sidepanel.html',
        welcome: 'welcome.html',
        workspace: 'workspace.html'
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name].js',
        assetFileNames: 'assets/[name][extname]'
      }
    }
  }
});
