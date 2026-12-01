import { buildLocalSuggestions } from '../shared/agent.js';
import { chooseCaptureTabCandidate, isCapturableTabUrl } from '../shared/capture-target.js';
import {
  clearSessionArchive,
  deleteCaptureChunks,
  hasCaptureChunks,
  loadCaptureChunks,
  saveCaptureChunks
} from './capture-archive.js';
import { BRAND_EXPORT_SUBJECT } from '../shared/brand.js';
import { createInitialEditorState, applyEditorOperation } from '../shared/editor-state.js';
import { createEditorRuntimeState } from '../shared/editor-contracts.js';
import { editorReducer } from '../shared/editor-reducer.js';
import { CAPTURE_ENGINE_DEFAULTS, DEFAULT_SETTINGS, MESSAGE_SCHEMA_VERSION, MESSAGE_TYPES, STORAGE_KEYS } from '../shared/constants.js';
import { normalizeSettings } from '../shared/settings.js';

const SESSION_DEFAULT = {
  contextByTab: {},
  suggestionCache: {},
  lastErrors: []
};

const CAPTURE_DEFAULT = {
  captureSessions: {},
  captureChunks: {},
  captureResults: {},
  captureErrors: {},
  captureHistory: []
};

const EDITOR_RUNTIME_DEFAULT = createEditorRuntimeState({
  document: {
    id: 'live-tab',
    type: 'image',
    source: 'active-tab',
    width: 0,
    height: 0,
    activePage: 1
  }
});

// Heavy image payloads can exceed chrome.storage.session quota quickly.
// Keep chunk data URLs in-memory and store only lightweight metadata in session storage.
const captureBlobCache = new Map();
const runtimeOperationControllers = new Map();
const pendingDownloadObjectUrls = new Map();
const abortedCaptureSessions = new Set();
const captureProgressRuntime = new Map();
const CAPTURE_DATA_UNAVAILABLE_MESSAGE = 'Capture image data expired from memory. Re-capture the page to open the editor.';
const STRICT_TOP_TOLERANCE_PX = 2;
const STRICT_TOP_RECAPTURE_ERROR = 'Capture failed strict top-coverage validation. Re-capture required.';

function ensureContext() {
  if (!chrome?.runtime?.id) {
    throw new Error('Extension context invalidated.');
  }
}

function toSerializableError(error) {
  return {
    message: error?.message || 'Unknown extension error.',
    name: error?.name || 'Error'
  };
}

function isCaptureVisibleTabQuotaError(error) {
  const message = String(error?.message || '');
  return message.includes('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND');
}

function asFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function buildFrameSignature(scrolled, dataUrl) {
  const actualX = Math.max(0, Number(scrolled?.x ?? 0));
  const actualY = Math.max(0, Number(scrolled?.y ?? 0));
  const clip = scrolled?.clip && typeof scrolled.clip === 'object'
    ? `${asFiniteNumber(scrolled.clip.x)}:${asFiniteNumber(scrolled.clip.y)}:${asFiniteNumber(scrolled.clip.width)}:${asFiniteNumber(scrolled.clip.height)}`
    : 'noclip';
  const capture = scrolled?.capture && typeof scrolled.capture === 'object'
    ? `${asFiniteNumber(scrolled.capture.x)}:${asFiniteNumber(scrolled.capture.y)}:${asFiniteNumber(scrolled.capture.width)}:${asFiniteNumber(scrolled.capture.height)}`
    : 'nocapture';
  // Avoid repeatedly slicing/allocating giant data URLs on the hot path.
  const payloadHint = `${String(dataUrl || '').length}:${String(dataUrl || '').charCodeAt(0) || 0}`;
  return `${actualX}|${actualY}|${clip}|${capture}|${payloadHint}`;
}

function hasStrictTopCoverage(chunks, tolerancePx = STRICT_TOP_TOLERANCE_PX) {
  let topCoverageY = Number.POSITIVE_INFINITY;
  for (const chunk of chunks) {
    if (!chunk || chunk.isMain !== true) continue;
    const frameY = Math.max(0, asFiniteNumber(chunk.y, 0));
    const captureY = Math.max(0, asFiniteNumber(chunk.capture?.y, 0));
    const paintY = frameY + captureY;
    topCoverageY = Math.min(topCoverageY, paintY);
  }
  if (!Number.isFinite(topCoverageY)) return false;
  return topCoverageY <= tolerancePx;
}

function assertStrictCaptureV2Result(captured) {
  if (Number(captured?.schemaVersion) < 2) return;
  if (!Array.isArray(captured?.chunks) || !captured.chunks.length) {
    throw new Error('Capture produced no frames. Re-capture required.');
  }
  for (const chunk of captured.chunks) {
    const clip = chunk?.clip;
    const capture = chunk?.capture;
    if (!clip || !capture) {
      throw new Error('Capture metadata incomplete (clip/capture missing). Re-capture required.');
    }
    const fields = ['x', 'y', 'width', 'height'];
    const clipFinite = fields.every((key) => Number.isFinite(Number(clip[key])));
    const captureFinite = fields.every((key) => Number.isFinite(Number(capture[key])));
    if (!clipFinite || !captureFinite || Number(clip.width) <= 0 || Number(clip.height) <= 0 || Number(capture.width) <= 0 || Number(capture.height) <= 0) {
      throw new Error('Capture metadata invalid for strict schema-v2 composition. Re-capture required.');
    }
  }
  if (!hasStrictTopCoverage(captured.chunks, STRICT_TOP_TOLERANCE_PX)) {
    throw new Error(STRICT_TOP_RECAPTURE_ERROR);
  }
}

async function guard(operationName, operation) {
  ensureContext();
  try {
    return await operation();
  } catch (error) {
    const serializable = toSerializableError(error);
    await pushSessionError(`${operationName}: ${serializable.message}`);
    throw Object.assign(new Error(serializable.message), serializable);
  }
}

async function getSessionState() {
  const stored = await chrome.storage.session.get(STORAGE_KEYS.SESSION_STATE);
  return { ...SESSION_DEFAULT, ...(stored[STORAGE_KEYS.SESSION_STATE] || {}) };
}

async function setSessionState(nextSessionState) {
  await chrome.storage.session.set({ [STORAGE_KEYS.SESSION_STATE]: nextSessionState });
}

async function pushSessionError(message) {
  const state = await getSessionState();
  const updated = {
    ...state,
    lastErrors: [{ message, ts: Date.now() }, ...state.lastErrors].slice(0, 30)
  };
  await setSessionState(updated);
}

async function getCaptureState() {
  const stored = await chrome.storage.session.get(STORAGE_KEYS.CAPTURE_STATE);
  return { ...CAPTURE_DEFAULT, ...(stored[STORAGE_KEYS.CAPTURE_STATE] || {}) };
}

async function setCaptureState(nextCaptureState) {
  await chrome.storage.session.set({ [STORAGE_KEYS.CAPTURE_STATE]: nextCaptureState });
}

async function getEditorRuntimeState() {
  const stored = await chrome.storage.session.get(STORAGE_KEYS.EDITOR_RUNTIME_STATE);
  return createEditorRuntimeState(stored[STORAGE_KEYS.EDITOR_RUNTIME_STATE] || EDITOR_RUNTIME_DEFAULT);
}

async function setEditorRuntimeState(nextEditorRuntimeState) {
  await chrome.storage.session.set({
    [STORAGE_KEYS.EDITOR_RUNTIME_STATE]: createEditorRuntimeState(nextEditorRuntimeState)
  });
}

async function reduceEditorRuntime(action) {
  const current = await getEditorRuntimeState();
  const next = editorReducer(current, action);
  await setEditorRuntimeState(next);
  return next;
}

async function runAbortableOperation(key, operation) {
  const existing = runtimeOperationControllers.get(key);
  existing?.abort();
  const controller = new AbortController();
  runtimeOperationControllers.set(key, controller);
  try {
    return await operation(controller.signal);
  } finally {
    if (runtimeOperationControllers.get(key) === controller) {
      runtimeOperationControllers.delete(key);
    }
  }
}

function uid(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

function revokePendingDownloadObjectUrl(downloadId) {
  const safeId = Number(downloadId);
  if (!Number.isFinite(safeId)) {
    return false;
  }
  const url = pendingDownloadObjectUrls.get(safeId);
  if (!url) {
    return false;
  }
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Object URL may already be revoked or invalid.
  }
  pendingDownloadObjectUrls.delete(safeId);
  return true;
}

async function inspectAndCleanupDownloadIfDone(downloadId) {
  const safeId = Number(downloadId);
  if (!Number.isFinite(safeId) || !chrome?.downloads?.search) {
    return;
  }
  const [item] = await chrome.downloads.search({ id: safeId });
  if (!item?.state) {
    return;
  }
  if (item.state === 'complete' || item.state === 'interrupted') {
    revokePendingDownloadObjectUrl(safeId);
  }
}

async function getSettings() {
  const raw = (await chrome.storage.local.get(STORAGE_KEYS.USER_SETTINGS))[STORAGE_KEYS.USER_SETTINGS] || {};
  return normalizeSettings({
    ...DEFAULT_SETTINGS,
    ...raw,
    ui: {
      ...DEFAULT_SETTINGS.ui,
      ...(raw.ui || {})
    },
    capture: {
      ...DEFAULT_SETTINGS.capture,
      ...(raw.capture || {})
    },
    exportDefaults: {
      ...DEFAULT_SETTINGS.exportDefaults,
      ...(raw.exportDefaults || {})
    },
    download: {
      ...DEFAULT_SETTINGS.download,
      ...(raw.download || {})
    },
    clipboard: {
      ...DEFAULT_SETTINGS.clipboard,
      ...(raw.clipboard || {})
    }
  });
}

async function setSettings(nextSettings) {
  await chrome.storage.local.set({ [STORAGE_KEYS.USER_SETTINGS]: nextSettings });
}

function sanitizeRelativeDownloadDirectory(value) {
  return String(value || '')
    .replace(/[^a-z0-9/_-]+/gi, '')
    .replace(/\/{2,}/g, '/')
    .replace(/\.\.+/g, '')
    .replace(/^\/+|\/+$/g, '');
}

function buildDownloadTargetFilename(filename, directory) {
  const safeName = String(filename || '').replace(/^\/+|\/+$/g, '');
  const safeDirectory = sanitizeRelativeDownloadDirectory(directory);
  if (!safeDirectory) return safeName;
  return `${safeDirectory}/${safeName}`;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) {
    throw new Error('No active tab is available.');
  }
  return tab;
}

async function getActiveTabId() {
  const tab = await getActiveTab();
  return tab.id;
}

function normalizeCaptureTabError(source = 'none') {
  if (source === 'none') {
    return 'No capturable web page is available. Open the page you want to capture, then try again.';
  }
  return `Cannot capture this extension/restricted page. Switched capture source: ${source}.`;
}

async function resolveCaptureTab({ requestedTabId } = {}) {
  let requestedTab = null;
  if (requestedTabId) {
    try {
      requestedTab = await chrome.tabs.get(requestedTabId);
    } catch {
      requestedTab = null;
    }
  }

  let activeTab = null;
  try {
    activeTab = await getActiveTab();
  } catch {
    activeTab = null;
  }

  const windowId = activeTab?.windowId ?? requestedTab?.windowId;
  let sameWindowTabs = [];
  if (Number.isFinite(windowId)) {
    try {
      sameWindowTabs = await chrome.tabs.query({ windowId });
    } catch {
      sameWindowTabs = [];
    }
  }

  const captureState = await getCaptureState();
  const historyCandidates = [];
  for (const entry of captureState.captureHistory || []) {
    const candidateId = Number(entry?.tabId);
    if (!Number.isFinite(candidateId)) continue;
    try {
      const tab = await chrome.tabs.get(candidateId);
      historyCandidates.push(tab);
    } catch {
      // stale tab id, ignore
    }
  }

  const resolved = chooseCaptureTabCandidate({
    requestedTab,
    activeTab,
    sameWindowTabs,
    historyTabs: historyCandidates
  });

  if (!resolved.tab) {
    throw new Error(normalizeCaptureTabError(resolved.source));
  }

  if (!isCapturableTabUrl(resolved.tab.url || '')) {
    throw new Error(normalizeCaptureTabError(resolved.source));
  }

  return {
    tab: resolved.tab,
    source: resolved.source,
    requestedWasCapturable: Boolean(requestedTab && isCapturableTabUrl(requestedTab.url || ''))
  };
}

async function getTabContext(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const basicContext = {
    tabId,
    title: tab.title || '',
    url: tab.url || '',
    hostname: (() => {
      try {
        return new URL(tab.url || '').hostname;
      } catch {
        return '';
      }
    })(),
    ts: Date.now()
  };

  // Only inject into injectable web pages — never extension pages or special URLs
  const isInjectable = tab.url &&
    !tab.url.startsWith('chrome://') &&
    !tab.url.startsWith('chrome-extension://') &&
    !tab.url.startsWith('about:') &&
    !tab.url.startsWith('devtools://') &&
    tab.url.startsWith('http');

  if (!isInjectable) {
    return { ...basicContext, signals: { hasFormFields: false, paragraphCount: 0, suspiciousFormCount: 0, hasVideo: false, selectedTextPreview: '' } };
  }

  try {
    const [signalResult] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        const suspiciousPattern = /(gift card|seed phrase|wallet connect|wire transfer)/i;
        const forms = [...document.querySelectorAll('form')];
        const paragraphs = document.querySelectorAll('p').length;
        const editable = document.querySelector('input, textarea, [contenteditable="true"]');

        return {
          hasFormFields: Boolean(editable),
          paragraphCount: paragraphs,
          suspiciousFormCount: forms.filter((form) => suspiciousPattern.test(form.innerText || '')).length,
          hasVideo: Boolean(document.querySelector('video')),
          selectedTextPreview: window.getSelection?.().toString().trim().slice(0, 120) || ''
        };
      }
    });

    return { ...basicContext, signals: signalResult?.result || {} };
  } catch {
    return {
      ...basicContext,
      signals: {
        hasFormFields: false,
        paragraphCount: 0,
        suspiciousFormCount: 0,
        hasVideo: false,
        selectedTextPreview: ''
      }
    };
  }
}

async function persistHistoryIfEnabled(context) {
  const settings = await getSettings();
  if (!settings.persistHistory) {
    return;
  }
  const stored = await chrome.storage.local.get(STORAGE_KEYS.HISTORY);
  const history = Array.isArray(stored[STORAGE_KEYS.HISTORY]) ? stored[STORAGE_KEYS.HISTORY] : [];
  history.unshift({
    ts: Date.now(),
    title: context.title,
    url: context.url,
    hostname: context.hostname
  });
  await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: history.slice(0, 120) });
}

async function refreshTabContext(tabId) {
  const context = await getTabContext(tabId);
  const state = await getSessionState();
  const nextState = {
    ...state,
    contextByTab: {
      ...state.contextByTab,
      [tabId]: context
    }
  };
  await setSessionState(nextState);
  await persistHistoryIfEnabled(context);
  return context;
}

async function computeSuggestions(tabId, forceRefresh = false) {
  const state = await getSessionState();
  const cached = state.suggestionCache[tabId];
  const shouldUseCache = cached && !forceRefresh && Date.now() - cached.ts < 15_000;
  if (shouldUseCache) {
    return cached;
  }

  const context = forceRefresh || !state.contextByTab[tabId] ? await refreshTabContext(tabId) : state.contextByTab[tabId];
  const localSuggestions = buildLocalSuggestions(context);

  const result = {
    ts: Date.now(),
    tabId,
    context,
    suggestions: localSuggestions
  };

  const nextState = await getSessionState();
  await setSessionState({
    ...nextState,
    suggestionCache: {
      ...nextState.suggestionCache,
      [tabId]: result
    }
  });
  return result;
}

async function runInActiveTab(tabId, func) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    func
  });
  return result?.result;
}

const macroHandlers = {
  'focus-primary-input': (tabId) =>
    runInActiveTab(tabId, () => {
      const candidates = ['input[type="search"]', '[role="searchbox"]', 'textarea', 'input[type="text"]', '[contenteditable="true"]'];
      const node = document.querySelector(candidates.join(','));
      if (!node) {
        return { ok: false, message: 'No editable field found on this page.' };
      }
      node.focus();
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return { ok: true, message: 'Focused the primary input field.' };
    }),
  'toggle-reader-cleanup': (tabId) =>
    runInActiveTab(tabId, () => {
      const marker = 'sitesnap-reader-cleanup';
      const existing = document.getElementById(marker);
      if (existing) {
        existing.remove();
        return { ok: true, message: 'Reader cleanup disabled.' };
      }
      const style = document.createElement('style');
      style.id = marker;
      style.textContent = `
        body { background: #0a1020 !important; color: #eaf2ff !important; line-height: 1.65 !important; }
        nav, aside, footer, [role="banner"], [role="complementary"], iframe, .ad, [class*="promo"] { display: none !important; }
        article, main, [role="main"] { max-width: 820px !important; margin: 24px auto !important; padding: 0 16px !important; }
      `;
      document.head.appendChild(style);
      return { ok: true, message: 'Reader cleanup enabled.' };
    }),
  'collect-headings': (tabId) =>
    runInActiveTab(tabId, () => {
      const headings = [...document.querySelectorAll('h1, h2, h3')]
        .map((node) => node.textContent?.trim())
        .filter(Boolean)
        .slice(0, 16);
      return {
        ok: true,
        message: headings.length ? `Captured ${headings.length} heading(s).` : 'No headings found.',
        headings
      };
    })
};

async function runMacro(tabId, macroId, confirmed) {
  if (!confirmed) {
    throw new Error('Macro execution requires explicit confirmation.');
  }
  const activeTabId = await getActiveTabId();
  if (activeTabId !== tabId) {
    throw new Error('Macro execution is limited to the currently active tab.');
  }
  const handler = macroHandlers[macroId];
  if (!handler) {
    throw new Error(`Unsupported macro: ${macroId}`);
  }
  await ensureTabOriginPermission(tabId);
  return handler(tabId);
}

async function sendTabMessage(tabId, message, timeoutMs = 5000, options = {}) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error(`Timed out waiting for ${message.type}.`));
    }, timeoutMs);

    const frameId = Number(options?.frameId);
    const route = Number.isFinite(frameId) ? { frameId } : undefined;
    chrome.tabs.sendMessage(tabId, message, route, (response) => {
      if (done) return;
      clearTimeout(timer);
      done = true;
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error || `Capture command failed: ${message.type}`));
        return;
      }
      resolve(response.data);
    });
  });
}

async function injectCaptureScript(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ['capture-content.js']
  });
}

async function discoverCaptureFrames(tabId) {
  const details = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      let frameRect = null;
      try {
        const frameEl = window.frameElement;
        if (frameEl && typeof frameEl.getBoundingClientRect === 'function') {
          const rect = frameEl.getBoundingClientRect();
          frameRect = {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          };
        }
      } catch {
        frameRect = null;
      }
      return {
        href: window.location.href,
        width: Math.round(window.innerWidth || 0),
        height: Math.round(window.innerHeight || 0),
        isTopFrame: window.top === window,
        frameRect
      };
    }
  });
  return (details || [])
    .filter((entry) => Number.isFinite(Number(entry?.frameId)))
    .map((entry) => ({
      frameId: Number(entry.frameId),
      result: entry?.result && typeof entry.result === 'object' ? entry.result : {}
    }));
}

function chooseDominantFrameRoute(candidates, dominantFrame) {
  if (!dominantFrame || !Array.isArray(candidates) || candidates.length === 0) return null;
  const usable = candidates.filter((entry) => entry.frameId !== 0);
  if (!usable.length) return null;

  const wantedUrl = String(dominantFrame.frameUrl || '').trim();
  const wantedRect = dominantFrame?.frameRect && typeof dominantFrame.frameRect === 'object'
    ? {
      width: Math.max(0, Number(dominantFrame.frameRect.width || 0)),
      height: Math.max(0, Number(dominantFrame.frameRect.height || 0))
    }
    : null;

  const byUrl = wantedUrl
    ? usable.filter((entry) => String(entry?.result?.href || '').trim() === wantedUrl)
    : [];

  const rank = (entry) => {
    const width = Math.max(0, Number(entry?.result?.width || 0));
    const height = Math.max(0, Number(entry?.result?.height || 0));
    const area = width * height;
    let penalty = 0;
    if (wantedRect) {
      penalty += Math.abs(width - wantedRect.width);
      penalty += Math.abs(height - wantedRect.height);
    }
    return { entry, area, penalty };
  };

  const pool = byUrl.length ? byUrl : usable;
  const scored = pool.map(rank).sort((a, b) => {
    if (a.penalty !== b.penalty) return a.penalty - b.penalty;
    return b.area - a.area;
  });
  return scored[0]?.entry || null;
}

async function broadcastCaptureProgress(payload) {
  try {
    await chrome.runtime.sendMessage({ type: MESSAGE_TYPES.CAPTURE_PROGRESS, payload });
  } catch {
    // no listener
  }
}

async function updateCaptureSession(sessionId, patch) {
  const captureState = await getCaptureState();
  const current = captureState.captureSessions[sessionId] || {};
  const nextSession = { ...current, ...patch, updatedAt: Date.now() };
  await setCaptureState({
    ...captureState,
    captureSessions: {
      ...captureState.captureSessions,
      [sessionId]: nextSession
    }
  });
  await broadcastCaptureProgress({ sessionId, ...nextSession });
  return nextSession;
}

async function markCaptureFailure(sessionId, errorMessage) {
  const captureState = await getCaptureState();
  await setCaptureState({
    ...captureState,
    captureErrors: {
      ...captureState.captureErrors,
      [sessionId]: { message: errorMessage, ts: Date.now() }
    }
  });
  await updateCaptureSession(sessionId, { status: 'failed', error: errorMessage });
}

function buildSingleViewportResult({ tab, init, mode, dataUrl }) {
  const viewportWidth = init.viewportWidth || 0;
  const viewportHeight = init.viewportHeight || 0;
  const frame = {
    x: 0,
    y: 0,
    clip: { x: 0, y: 0, width: viewportWidth, height: viewportHeight },
    capture: { x: 0, y: 0, width: viewportWidth, height: viewportHeight },
    isMain: true,
    isTopOfElt: true
  };
  return {
    tabId: tab.id,
    tabTitle: tab.title || '',
    url: tab.url || '',
    schemaVersion: 2,
    mode,
    canvasBg: init.canvasBg || null,
    bgRegions: Array.isArray(init.bgRegions) ? init.bgRegions : [],
    metrics: {
      fullHeight: viewportHeight,
      fullWidth: viewportWidth,
      viewportHeight,
      viewportWidth,
      dpr: init.dpr || 1,
      overlap: 0,
      stride: viewportHeight,
      positions: [0]
    },
    chunks: [{ index: 0, dataUrl, ...frame }],
    frames: [{ index: 0, ...frame }]
  };
}

async function performCapturePass({ tab, sessionId, mode }) {
  await injectCaptureScript(tab.id);

  const initPayload = {
    mode,
    settleMs: CAPTURE_ENGINE_DEFAULTS.settleMs
  };
  const topRoute = { frameId: 0, kind: 'document' };
  let activeRoute = { ...topRoute };
  let init = await sendTabMessage(tab.id, {
    type: 'SITESNAP_CAPTURE_INIT',
    payload: initPayload
  }, CAPTURE_ENGINE_DEFAULTS.initTimeoutMs, { frameId: topRoute.frameId });

  const dominantFrame = init?.dominantFrame && typeof init.dominantFrame === 'object'
    ? init.dominantFrame
    : null;
  if (dominantFrame) {
    try {
      const candidates = await discoverCaptureFrames(tab.id);
      const selected = chooseDominantFrameRoute(candidates, dominantFrame);
      if (selected && selected.frameId !== 0) {
        const frameInit = await sendTabMessage(tab.id, {
          type: 'SITESNAP_CAPTURE_INIT',
          payload: {
            ...initPayload,
            frameCaptureMode: 'dominant-iframe',
            dominantFrameOffset: dominantFrame.captureOffset || { x: 0, y: 0 }
          }
        }, CAPTURE_ENGINE_DEFAULTS.initTimeoutMs, { frameId: selected.frameId });
        await sendTabMessage(tab.id, { type: 'SITESNAP_CAPTURE_RESTORE' }, CAPTURE_ENGINE_DEFAULTS.restoreTimeoutMs, { frameId: topRoute.frameId }).catch(() => undefined);
        init = frameInit;
        activeRoute = { frameId: selected.frameId, kind: 'dominant-frame' };
      }
    } catch {
      activeRoute = { ...topRoute };
    }
  }

  let numPositions = Math.max(0, Number(init.numPositions || 0));
  if (numPositions === 0) {
    // Single viewport page — capture once and return
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    await sendTabMessage(tab.id, { type: 'SITESNAP_CAPTURE_RESTORE' }, CAPTURE_ENGINE_DEFAULTS.restoreTimeoutMs, { frameId: activeRoute.frameId }).catch(() => undefined);
    return buildSingleViewportResult({ tab, init, mode, dataUrl });
  }

  // fast-capture capture loop: iterate over pre-computed positions
  const chunks = [];
  const CAPTURE_INTERVAL_MS = CAPTURE_ENGINE_DEFAULTS.captureIntervalMs;
  const ADAPTIVE_INTERVAL = CAPTURE_ENGINE_DEFAULTS.adaptiveCaptureInterval || {};
  const adaptiveEnabled = ADAPTIVE_INTERVAL.enabled !== false;
  const intervalFloorMs = Math.max(120, Number(ADAPTIVE_INTERVAL.floorMs || CAPTURE_INTERVAL_MS));
  const intervalCeilingMs = Math.max(intervalFloorMs, Number(ADAPTIVE_INTERVAL.ceilingMs || CAPTURE_INTERVAL_MS));
  const intervalStartMs = Math.min(intervalCeilingMs, Math.max(intervalFloorMs, Number(ADAPTIVE_INTERVAL.startMs || CAPTURE_INTERVAL_MS)));
  const intervalBackoffStepMs = Math.max(10, Number(ADAPTIVE_INTERVAL.backoffStepMs || 80));
  const intervalRecoverStepMs = Math.max(5, Number(ADAPTIVE_INTERVAL.recoverStepMs || 20));
  const intervalRecoverEverySuccesses = Math.max(1, Number(ADAPTIVE_INTERVAL.recoverEverySuccesses || 2));
  const SESSION_PROGRESS_INTERVAL_MS = 900;
  const MAX_REPEATED_SIGNATURES = 6;
  let nextCaptureTarget = 0;
  let currentCaptureIntervalMs = adaptiveEnabled ? intervalStartMs : CAPTURE_INTERVAL_MS;
  let successesSinceBackoff = 0;
  let lastProgressPersistTs = 0;
  let maxFrameBudget = Math.max(240, numPositions * 4);
  let i = 0;
  let progressDenominator = Math.max(1, numPositions);
  let lastSignature = '';
  let repeatedSignatureCount = 0;
  const benchmark = {
    startedAt: Date.now(),
    framesRequested: 0,
    framesCaptured: 0,
    skippedFrames: 0,
    dedupedTailFrames: 0,
    scrollMs: 0,
    rateWaitMs: 0,
    captureMs: 0,
    packMs: 0,
    repeatedSignatureAbort: false,
    frameRoutingFallback: false,
    intervalMinMs: currentCaptureIntervalMs,
    intervalMaxMs: currentCaptureIntervalMs,
    quotaBackoffCount: 0
  };

  while (chunks.length < maxFrameBudget) {
    if (abortedCaptureSessions.has(sessionId)) {
      throw new Error('Capture aborted by user.');
    }

    // SCROLL: content script scrolls to pre-computed position (20ms settle)
    const scrollStart = Date.now();
    let scrolled;
    try {
      scrolled = await sendTabMessage(tab.id, {
        type: 'SITESNAP_CAPTURE_SCROLL',
        payload: {
          index: i,
          settleMs: CAPTURE_ENGINE_DEFAULTS.settleMs
        }
      }, 5000, { frameId: activeRoute.frameId });
    } catch (error) {
      if (activeRoute.frameId !== topRoute.frameId) {
        benchmark.frameRoutingFallback = true;
        await sendTabMessage(tab.id, { type: 'SITESNAP_CAPTURE_RESTORE' }, CAPTURE_ENGINE_DEFAULTS.restoreTimeoutMs, { frameId: activeRoute.frameId }).catch(() => undefined);
        init = await sendTabMessage(tab.id, {
          type: 'SITESNAP_CAPTURE_INIT',
          payload: initPayload
        }, CAPTURE_ENGINE_DEFAULTS.initTimeoutMs, { frameId: topRoute.frameId });
        activeRoute = { ...topRoute };
        numPositions = Math.max(0, Number(init.numPositions || 0));
        if (numPositions === 0) {
          const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
          await sendTabMessage(tab.id, { type: 'SITESNAP_CAPTURE_RESTORE' }, CAPTURE_ENGINE_DEFAULTS.restoreTimeoutMs, { frameId: activeRoute.frameId }).catch(() => undefined);
          return buildSingleViewportResult({ tab, init, mode, dataUrl });
        }
        maxFrameBudget = Math.max(240, numPositions * 4);
        i = 0;
        chunks.length = 0;
        progressDenominator = Math.max(1, numPositions);
        lastSignature = '';
        repeatedSignatureCount = 0;
        continue;
      }
      throw error;
    }
    benchmark.scrollMs += Date.now() - scrollStart;

    if (scrolled?.done) {
      break;
    }
    progressDenominator = Math.max(progressDenominator, Number(scrolled?.totalPositions || 0));
    benchmark.framesRequested += 1;

    if (scrolled?.skipCapture) {
      benchmark.skippedFrames += 1;
      i += 1;
      continue;
    }

    // Skip frame positions (iframe capture not supported yet)
    if (scrolled?.isFrame) {
      benchmark.skippedFrames += 1;
      i += 1;
      continue;
    }

    const topCandidate = scrolled?.isMain === true
      && Number(scrolled?.scrollY || 0) === 0
      && Math.max(0, Number(scrolled?.clip?.y || 0)) <= STRICT_TOP_TOLERANCE_PX;
    if (topCandidate && Math.max(0, Number(scrolled?.y || 0)) > STRICT_TOP_TOLERANCE_PX) {
      throw new Error(STRICT_TOP_RECAPTURE_ERROR);
    }

    // Enforce rate limit immediately before capture call
    const captureNow = Date.now();
    if (nextCaptureTarget > 0 && captureNow < nextCaptureTarget) {
      const waitMs = nextCaptureTarget - captureNow;
      const waitStart = Date.now();
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      benchmark.rateWaitMs += Date.now() - waitStart;
    }

    // Capture the visible tab
    const captureStart = Date.now();
    let dataUrl = '';
    for (;;) {
      try {
        dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        if (adaptiveEnabled) {
          successesSinceBackoff += 1;
          if (successesSinceBackoff >= intervalRecoverEverySuccesses) {
            currentCaptureIntervalMs = Math.max(intervalFloorMs, currentCaptureIntervalMs - intervalRecoverStepMs);
            successesSinceBackoff = 0;
          }
        }
        break;
      } catch (error) {
        if (!isCaptureVisibleTabQuotaError(error)) throw error;
        if (adaptiveEnabled) {
          benchmark.quotaBackoffCount += 1;
          currentCaptureIntervalMs = Math.min(intervalCeilingMs, currentCaptureIntervalMs + intervalBackoffStepMs);
          successesSinceBackoff = 0;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    benchmark.captureMs += Date.now() - captureStart;
    benchmark.intervalMinMs = Math.min(benchmark.intervalMinMs, currentCaptureIntervalMs);
    benchmark.intervalMaxMs = Math.max(benchmark.intervalMaxMs, currentCaptureIntervalMs);
    nextCaptureTarget = Date.now() + (adaptiveEnabled ? currentCaptureIntervalMs : CAPTURE_INTERVAL_MS);

    const packStart = Date.now();
    const actualX = Math.max(0, Number(scrolled?.x ?? 0));
    const actualY = Math.max(0, Number(scrolled?.y ?? 0));
    const clip = scrolled?.clip && typeof scrolled.clip === 'object' ? {
      x: Math.max(0, Number(scrolled.clip.x || 0)),
      y: Math.max(0, Number(scrolled.clip.y || 0)),
      width: Math.max(1, Number(scrolled.clip.width || init.viewportWidth || 1)),
      height: Math.max(1, Number(scrolled.clip.height || init.viewportHeight || 1))
    } : null;
    const capture = scrolled?.capture && typeof scrolled.capture === 'object' ? {
      x: Math.max(0, Number(scrolled.capture.x || 0)),
      y: Math.max(0, Number(scrolled.capture.y || 0)),
      width: Math.max(1, Number(scrolled.capture.width || init.viewportWidth || 1)),
      height: Math.max(1, Number(scrolled.capture.height || init.viewportHeight || 1))
    } : null;
    const signature = buildFrameSignature({ ...scrolled, x: actualX, y: actualY, clip, capture }, dataUrl);
    const isSameAsPrevious = signature === lastSignature;
    if (isSameAsPrevious) {
      repeatedSignatureCount += 1;
    } else {
      repeatedSignatureCount = 1;
      lastSignature = signature;
    }
    if (repeatedSignatureCount > MAX_REPEATED_SIGNATURES) {
      benchmark.repeatedSignatureAbort = true;
      throw new Error('Capture halted: repeated identical frame signature detected.');
    }
    if (isSameAsPrevious && Number(scrolled?.remainingPositions || 0) <= 2 && chunks.length > 0) {
      benchmark.dedupedTailFrames += 1;
      benchmark.packMs += Date.now() - packStart;
      i += 1;
      continue;
    }

    chunks.push({
      index: chunks.length,
      x: actualX,
      y: actualY,
      dataUrl,
      clip,
      capture,
      isMain: scrolled?.isMain === true,
      isTopOfElt: scrolled?.isTopOfElt === true
    });
    benchmark.framesCaptured += 1;
    benchmark.packMs += Date.now() - packStart;

    // Progress update
    const progress = Math.round(((i + 1) / Math.max(1, progressDenominator)) * 100);
    const now = Date.now();
    captureProgressRuntime.set(sessionId, {
      status: mode === 'fallback' ? 'retrying' : 'running',
      progress: Math.min(99, progress),
      retryMode: mode,
      frameCount: chunks.length
    });
    if (now - lastProgressPersistTs >= SESSION_PROGRESS_INTERVAL_MS || progress >= 99) {
      lastProgressPersistTs = now;
      await updateCaptureSession(sessionId, captureProgressRuntime.get(sessionId));
    }
    i += 1;
  }
  if (chunks.length >= maxFrameBudget) {
    throw new Error('Capture halted: frame budget exceeded while waiting for completion.');
  }

  // RESTORE: undo all CSS mutations and restore scroll positions
  await sendTabMessage(tab.id, { type: 'SITESNAP_CAPTURE_RESTORE' }, CAPTURE_ENGINE_DEFAULTS.restoreTimeoutMs, { frameId: activeRoute.frameId }).catch(() => undefined);

  // Build result metrics
  const capturedPositions = [...new Set(chunks.map((c) => c.y))].sort((a, b) => a - b);

  return {
    tabId: tab.id,
    tabTitle: tab.title || '',
    url: tab.url || '',
    schemaVersion: 2,
    mode,
    canvasBg: init.canvasBg || null,
    bgRegions: Array.isArray(init.bgRegions) ? init.bgRegions : [],
    metrics: {
      fullHeight: Math.max(init.viewportHeight || 0, init.fullHeight || 0),
      fullWidth: Math.max(init.viewportWidth || 0, init.fullWidth || 0),
      viewportHeight: init.viewportHeight || 0,
      viewportWidth: init.viewportWidth || 0,
      dpr: init.dpr || 1,
      overlap: 0,
      stride: init.viewportHeight || 0,
      positions: capturedPositions.length ? capturedPositions : [0],
      benchmark: {
        ...benchmark,
        finishedAt: Date.now(),
        totalMs: Date.now() - benchmark.startedAt
      }
    },
    chunks,
    frames: chunks.map((chunk) => ({
      index: chunk.index,
      x: chunk.x,
      y: chunk.y,
      clip: chunk.clip,
      capture: chunk.capture,
      isMain: chunk.isMain,
      isTopOfElt: chunk.isTopOfElt
    }))
  };
}


async function startScrollCapture({ tabId } = {}) {
  const { tab } = await resolveCaptureTab({ requestedTabId: tabId });
  ensureCaptureHostPermission(tab.url || '');
  const sessionId = uid('capture');
  abortedCaptureSessions.delete(sessionId);
  captureProgressRuntime.set(sessionId, {
    status: 'running',
    progress: 0,
    retryMode: 'standard',
    frameCount: 0
  });
  await updateCaptureSession(sessionId, {
    sessionId,
    tabId: tab.id,
    url: tab.url || '',
    startedAt: Date.now(),
    status: 'running',
    progress: 0,
    retryMode: 'standard',
    frameCount: 0
  });

  try {
    let captured;
    const shouldRetryInFallbackMode = (error) => {
      const message = String(error?.message || '');
      return message.includes('Capture aborted by user.') === false;
    };
    try {
      captured = await performCapturePass({ tab, sessionId, mode: 'standard' });
    } catch (error) {
      if (!shouldRetryInFallbackMode(error)) {
        throw error;
      }
      await updateCaptureSession(sessionId, { status: 'retrying', retryMode: 'fallback' });
      captured = await performCapturePass({ tab, sessionId, mode: 'fallback' });
    }
    assertStrictCaptureV2Result(captured);

    const captureState = await getCaptureState();
    const chunkRefs = await saveCaptureChunks(sessionId, captured.chunks);
    captureBlobCache.set(sessionId, captured.chunks);
    if (captureBlobCache.size > 8) {
      const oldest = captureBlobCache.keys().next().value;
      if (oldest) {
        captureBlobCache.delete(oldest);
      }
    }
    const result = {
      sessionId,
      createdAt: Date.now(),
      tabId: tab.id,
      tabTitle: captured.tabTitle,
      url: captured.url,
      schemaVersion: Number(captured.schemaVersion || 1),
      mode: captured.mode,
      canvasBg: captured.canvasBg || null,
      bgRegions: Array.isArray(captured.bgRegions) ? captured.bgRegions : [],
      metrics: captured.metrics,
      frames: Array.isArray(captured.frames) ? captured.frames : [],
      chunkRefs,
      editorState: createInitialEditorState(),
      exports: {}
    };
    const historyEntry = {
      sessionId,
      tabId: tab.id,
      ts: Date.now(),
      tabTitle: captured.tabTitle,
      url: captured.url,
      status: 'completed',
      frameCount: captured.chunks.length,
      retryMode: captured.mode
    };
    // History is bounded; prune the per-session maps to the same retained set
    // so long browser sessions cannot grow chrome.storage.session without bound.
    const nextHistory = [historyEntry, ...captureState.captureHistory].slice(0, 20);
    const retainedIds = new Set([sessionId]);
    for (const entry of nextHistory) {
      if (entry?.sessionId) {
        retainedIds.add(entry.sessionId);
      }
    }
    const pickRetainedSessions = (map = {}) => Object.fromEntries(
      Object.entries(map).filter(([id]) => retainedIds.has(id))
    );
    await setCaptureState({
      ...captureState,
      captureChunks: {
        ...pickRetainedSessions(captureState.captureChunks),
        [sessionId]: chunkRefs
      },
      captureResults: {
        ...pickRetainedSessions(captureState.captureResults),
        [sessionId]: result
      },
      captureSessions: pickRetainedSessions(captureState.captureSessions),
      captureErrors: pickRetainedSessions(captureState.captureErrors),
      captureHistory: nextHistory
    });
    await updateCaptureSession(sessionId, {
      status: 'completed',
      completedAt: Date.now(),
      progress: 100,
      frameCount: captured.chunks.length
    });
    return {
      sessionId,
      status: 'completed',
      frameCount: captured.chunks.length,
      retryMode: captured.mode
    };
  } catch (error) {
    await markCaptureFailure(sessionId, error.message || 'Capture failed.');
    throw error;
  } finally {
    abortedCaptureSessions.delete(sessionId);
    captureProgressRuntime.delete(sessionId);
  }
}

async function abortCapture({ sessionId }) {
  if (!sessionId) {
    throw new Error('sessionId is required to abort capture.');
  }
  abortedCaptureSessions.add(sessionId);
  await updateCaptureSession(sessionId, {
    status: 'aborted',
    completedAt: Date.now()
  });
  return { sessionId, aborted: true };
}

async function getCaptureStatus({ sessionId } = {}) {
  const captureState = await getCaptureState();
  const history = await Promise.all((captureState.captureHistory || []).map(async (entry) => {
    const id = entry?.sessionId;
    if (!id) {
      return { ...entry, available: false };
    }
    const hasMetadata = Boolean(captureState.captureResults[id]);
    if (!hasMetadata) {
      return { ...entry, available: false, status: 'unavailable' };
    }
    const available = captureBlobCache.has(id) || await hasCaptureChunks(id);
    let capturable = false;
    const sourceTabId = Number(entry?.tabId);
    if (Number.isFinite(sourceTabId)) {
      try {
        const sourceTab = await chrome.tabs.get(sourceTabId);
        capturable = isCapturableTabUrl(sourceTab?.url || '');
      } catch {
        capturable = false;
      }
    }
    return {
      ...entry,
      sourceTabId: Number.isFinite(sourceTabId) ? sourceTabId : null,
      capturable,
      available,
      status: available ? entry.status : 'unavailable'
    };
  }));
  if (!sessionId) {
    return {
      sessions: captureState.captureSessions,
      history
    };
  }
  return {
    session: captureState.captureSessions[sessionId] || null,
    history
  };
}

async function openEditor({ sessionId }) {
  if (!sessionId) {
    throw new Error('sessionId is required to open editor.');
  }
  const captureState = await getCaptureState();
  if (!captureState.captureResults[sessionId]) {
    throw new Error('Capture session not found.');
  }
  const available = captureBlobCache.has(sessionId) || await hasCaptureChunks(sessionId);
  if (!available) {
    throw new Error(CAPTURE_DATA_UNAVAILABLE_MESSAGE);
  }
  const url = chrome.runtime.getURL(`editor.html?session=${encodeURIComponent(sessionId)}`);
  await chrome.tabs.create({ url });
  return { opened: true, sessionId };
}

async function getCaptureResult({ sessionId }) {
  if (!sessionId) {
    throw new Error('sessionId is required.');
  }
  const captureState = await getCaptureState();
  const result = captureState.captureResults[sessionId];
  if (!result) {
    throw new Error('Capture result not found.');
  }
  let chunks = captureBlobCache.get(sessionId);
  if (!chunks || !chunks.length) {
    chunks = await loadCaptureChunks(sessionId);
    if (chunks.length) {
      captureBlobCache.set(sessionId, chunks);
      if (captureBlobCache.size > 8) {
        const oldest = captureBlobCache.keys().next().value;
        if (oldest && oldest !== sessionId) {
          captureBlobCache.delete(oldest);
        }
      }
    }
  }
  if (!chunks || !chunks.length) {
    throw new Error(CAPTURE_DATA_UNAVAILABLE_MESSAGE);
  }
  return {
    ...result,
    chunks
  };
}

async function applyCaptureEditorOperation({ sessionId, operation }) {
  if (!sessionId || !operation) {
    throw new Error('sessionId and operation are required.');
  }
  const captureState = await getCaptureState();
  const result = captureState.captureResults[sessionId];
  if (!result) {
    throw new Error('Capture result not found.');
  }
  const nextEditorState = applyEditorOperation(result.editorState, operation);
  await setCaptureState({
    ...captureState,
    captureResults: {
      ...captureState.captureResults,
      [sessionId]: {
        ...result,
        editorState: nextEditorState
      }
    }
  });
  return nextEditorState;
}

async function deleteCapture({ sessionId }) {
  if (!sessionId) {
    throw new Error('sessionId is required to delete a capture.');
  }
  const captureState = await getCaptureState();
  const { [sessionId]: _removedResult, ...remainingResults } = captureState.captureResults;
  const { [sessionId]: _removedSession, ...remainingSessions } = captureState.captureSessions;
  const { [sessionId]: _removedChunks, ...remainingChunks } = captureState.captureChunks;
  const { [sessionId]: _removedError, ...remainingErrors } = captureState.captureErrors || {};
  const updatedHistory = (captureState.captureHistory || []).filter((entry) => entry.sessionId !== sessionId);
  await setCaptureState({
    ...captureState,
    captureResults: remainingResults,
    captureSessions: remainingSessions,
    captureChunks: remainingChunks,
    captureErrors: remainingErrors,
    captureHistory: updatedHistory
  });
  captureBlobCache.delete(sessionId);
  await deleteCaptureChunks(sessionId);
  return { sessionId, deleted: true };
}

async function exportCapture({ sessionId, pngDataUrl, pdfDataUrl, exportMeta }) {
  if (!sessionId) {
    throw new Error('sessionId is required.');
  }
  const captureState = await getCaptureState();
  const result = captureState.captureResults[sessionId];
  if (!result) {
    throw new Error('Capture result not found.');
  }
  const exportsMeta = {
    ...(exportMeta || {}),
    hasPngPreview: Boolean(pngDataUrl),
    hasPdfPreview: Boolean(pdfDataUrl),
    exportedAt: Date.now()
  };
  await setCaptureState({
    ...captureState,
    captureResults: {
      ...captureState.captureResults,
      [sessionId]: {
        ...result,
        exports: exportsMeta
      }
    }
  });
  // File delivery is handled by the caller through chrome.downloads.
  // Extension pages must not navigate tabs to data: URLs (blocked top-level
  // navigation), so pngDataUrl/pdfDataUrl previews are recorded, never opened.
  return { sessionId, exported: true };
}

async function openSidePanelForActiveTab() {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab?.windowId) {
    throw new Error('No active window available for side panel.');
  }
  await chrome.sidePanel.open({ windowId: activeTab.windowId });
  return { opened: true };
}

function toCaptureOriginPattern(urlString) {
  try {
    const parsed = new URL(urlString);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}/*`;
  } catch {
    return null;
  }
}

async function ensureCaptureHostPermission(tabUrl) {
  const originPattern = toCaptureOriginPattern(tabUrl);
  if (!originPattern) {
    throw new Error('This page is restricted and cannot be captured (for example chrome:// or extension pages).');
  }
  // Host access is declared via optional_host_permissions and granted at runtime
  // per site when capture starts, matching the store listing and privacy policy.
  const permissionsApi = chrome?.permissions;
  if (permissionsApi?.contains && permissionsApi?.request) {
    const origins = [originPattern];
    const alreadyGranted = await permissionsApi.contains({ origins }).catch(() => false);
    if (!alreadyGranted) {
      const granted = await permissionsApi.request({ origins }).catch(() => false);
      if (!granted) {
        throw new Error('Site access was not granted. Approve access for this site and try capturing again.');
      }
    }
  }
  return originPattern;
}

async function ensureTabOriginPermission(tabId) {
  const tab = await chrome.tabs.get(tabId);
  await ensureCaptureHostPermission(tab?.url || '');
}

async function inferEditorDocumentFromContext() {
  const context = await refreshTabContext(await getActiveTabId());
  return {
    id: `tab-${context.tabId}`,
    type: context.url?.toLowerCase().includes('.pdf') ? 'pdf' : 'image',
    source: context.url || 'active-tab',
    width: 0,
    height: 0,
    activePage: 1
  };
}

async function initEditorRuntimeState() {
  const current = await getEditorRuntimeState();
  if (current.document?.id && current.document.id !== 'live-tab') {
    return current;
  }
  const document = await inferEditorDocumentFromContext();
  return reduceEditorRuntime({
    type: MESSAGE_TYPES.EDITOR_INIT,
    payload: { state: { ...current, document } }
  });
}

async function fetchInspectorData() {
  const runtime = await getEditorRuntimeState();
  return {
    fileName: runtime.document.source?.split('/').pop() || 'active-tab',
    documentType: runtime.document.type,
    size: runtime.document.width && runtime.document.height ? `${runtime.document.width}x${runtime.document.height}` : 'Unknown',
    pageCount: runtime.document.pageCount || 1,
    metadata: {
      updatedAt: runtime.updatedAt
    }
  };
}

async function scanFormsInActiveTab() {
  const tabId = await getActiveTabId();
  await ensureTabOriginPermission(tabId);
  return runInActiveTab(tabId, () => {
    const controls = [...document.querySelectorAll('input, textarea, select')].slice(0, 20);
    return controls.map((node, index) => {
      const id = node.id || `field-${index + 1}`;
      const label = node.getAttribute('aria-label') || node.getAttribute('name') || node.id || node.tagName.toLowerCase();
      const fieldType = String(node.type || '').toLowerCase();
      // Never pull secrets into extension storage: password/hidden values stay blank.
      const isSensitiveField = node.tagName.toLowerCase() === 'input' && (fieldType === 'password' || fieldType === 'hidden');
      return {
        id,
        label,
        kind: node.tagName.toLowerCase(),
        value: isSensitiveField ? '' : ('value' in node ? node.value : '')
      };
    });
  });
}

async function setFormFieldValue({ id, value, opId }) {
  if (!id) {
    throw new Error('Form field id is required.');
  }
  return reduceEditorRuntime({
    type: MESSAGE_TYPES.FORM_SET_VALUE,
    payload: { id, value, opId }
  });
}

async function shareExportTarget({ target }) {
  const text = encodeURIComponent(target || BRAND_EXPORT_SUBJECT);
  const subject = encodeURIComponent(BRAND_EXPORT_SUBJECT);
  const url = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${text}`;
  await chrome.tabs.create({ url });
  return { shared: true, target: target || '' };
}

const handlers = {
  async [MESSAGE_TYPES.GET_CONTEXT]({ tabId }) {
    const resolvedTabId = tabId || (await getActiveTabId());
    const state = await getSessionState();
    if (state.contextByTab[resolvedTabId]) {
      return state.contextByTab[resolvedTabId];
    }
    return refreshTabContext(resolvedTabId);
  },
  async [MESSAGE_TYPES.GET_SUGGESTIONS]({ tabId, forceRefresh }) {
    const resolvedTabId = tabId || (await getActiveTabId());
    return computeSuggestions(resolvedTabId, Boolean(forceRefresh));
  },
  async [MESSAGE_TYPES.RUN_MACRO]({ tabId, macroId, confirmed }) {
    if (!tabId || !macroId) {
      throw new Error('tabId and macroId are required.');
    }
    return runMacro(tabId, macroId, confirmed);
  },
  async [MESSAGE_TYPES.SETTINGS_UPDATE]({ patch }) {
    const current = await getSettings();
    const next = normalizeSettings({
      ...current,
      ...patch,
      ui: {
        ...current.ui,
        ...(patch?.ui || {})
      },
      capture: {
        ...current.capture,
        ...(patch?.capture || {})
      },
      exportDefaults: {
        ...current.exportDefaults,
        ...(patch?.exportDefaults || {})
      },
      download: {
        ...current.download,
        ...(patch?.download || {})
      },
      clipboard: {
        ...current.clipboard,
        ...(patch?.clipboard || {})
      }
    });
    if (!next.persistHistory) {
      await chrome.storage.local.remove(STORAGE_KEYS.HISTORY);
    }
    await setSettings(next);
    return next;
  },
  async [MESSAGE_TYPES.OPEN_SIDE_PANEL]() {
    return openSidePanelForActiveTab();
  },
  async [MESSAGE_TYPES.START_SCROLL_CAPTURE](payload) {
    return startScrollCapture(payload);
  },
  async [MESSAGE_TYPES.GET_CAPTURE_STATUS](payload) {
    return getCaptureStatus(payload);
  },
  async [MESSAGE_TYPES.CAPTURE_ABORT](payload) {
    return abortCapture(payload);
  },
  async [MESSAGE_TYPES.OPEN_EDITOR](payload) {
    return openEditor(payload);
  },
  async [MESSAGE_TYPES.GET_CAPTURE_RESULT](payload) {
    return getCaptureResult(payload);
  },
  async [MESSAGE_TYPES.APPLY_EDITOR_OP](payload) {
    return applyCaptureEditorOperation(payload);
  },
  async [MESSAGE_TYPES.EXPORT_CAPTURE](payload) {
    return exportCapture(payload);
  },
  async [MESSAGE_TYPES.EDITOR_INIT]() {
    return initEditorRuntimeState();
  },
  async [MESSAGE_TYPES.VIEW_SET]({ patch, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.VIEW_SET,
      payload: { ...(patch || {}), opId }
    });
  },
  async [MESSAGE_TYPES.TOOL_SET]({ tool, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.TOOL_SET,
      payload: { tool, opId }
    });
  },
  async [MESSAGE_TYPES.SELECTION_APPLY](payload) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.SELECTION_APPLY,
      payload
    });
  },
  async [MESSAGE_TYPES.SELECTION_STYLE_SET]({ patch, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.SELECTION_STYLE_SET,
      payload: { ...(patch || {}), opId }
    });
  },
  async [MESSAGE_TYPES.ANNOTATION_ADD]({ annotation, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.ANNOTATION_ADD,
      payload: { annotation, opId }
    });
  },
  async [MESSAGE_TYPES.ANNOTATION_UPDATE]({ id, patch, entityId, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.ANNOTATION_UPDATE,
      payload: { id, entityId, patch, opId }
    });
  },
  async [MESSAGE_TYPES.STYLE_SET]({ patch, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.STYLE_SET,
      payload: { ...(patch || {}), opId }
    });
  },
  async [MESSAGE_TYPES.ADJUST_APPLY]({ adjustments, previewOnly, commit, opId }) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.ADJUST_APPLY,
      payload: {
        adjustments,
        previewOnly,
        commit,
        opId
      }
    });
  },
  async [MESSAGE_TYPES.HISTORY_STEP](payload) {
    return reduceEditorRuntime({
      type: MESSAGE_TYPES.HISTORY_STEP,
      payload
    });
  },
  async [MESSAGE_TYPES.FORM_SCAN](payload) {
    return runAbortableOperation('FORM_SCAN', async () => {
      const forms = await scanFormsInActiveTab();
      return reduceEditorRuntime({
        type: MESSAGE_TYPES.FORM_SCAN,
        payload: { forms: Array.isArray(forms) ? forms : [], opId: payload?.opId }
      });
    });
  },
  async [MESSAGE_TYPES.FORM_SET_VALUE](payload) {
    return setFormFieldValue(payload);
  },
  async [MESSAGE_TYPES.INSPECTOR_FETCH]() {
    return runAbortableOperation('INSPECTOR_FETCH', () => fetchInspectorData());
  },
  async [MESSAGE_TYPES.EXPORT_SHARE](payload) {
    return runAbortableOperation('EXPORT_SHARE', () => shareExportTarget(payload));
  },
  async [MESSAGE_TYPES.CAPTURE_PROGRESS]() {
    return { ignored: true };
  },
  async [MESSAGE_TYPES.DOWNLOAD_FILE]({ url, filename, options }) {
    if (!url || !filename) throw new Error('url and filename are required.');
    if (!chrome?.downloads?.download) {
      throw new Error('chrome.downloads is not available in this context.');
    }
    const settings = await getSettings();
    const directory = typeof options?.directory === 'string' ? options.directory : settings.download?.directory;
    const saveAs = typeof options?.saveAs === 'boolean' ? options.saveAs : Boolean(settings.download?.saveAs);
    const resolvedFilename = buildDownloadTargetFilename(filename, directory);
    const downloadId = await chrome.downloads.download({ url, filename: resolvedFilename, saveAs });
    if (url.startsWith('blob:')) {
      pendingDownloadObjectUrls.set(downloadId, url);
      await inspectAndCleanupDownloadIfDone(downloadId);
    }
    return { downloadId, filename: resolvedFilename };
  },
  async [MESSAGE_TYPES.DELETE_CAPTURE](payload) {
    return deleteCapture(payload);
  }
};

async function handleMessage(request) {
  const type = request?.type;
  const version = Number(request?.version || MESSAGE_SCHEMA_VERSION);
  const payload = request?.payload || {};
  if (!type || !handlers[type]) {
    throw new Error(`Unknown message type: ${type || 'undefined'}`);
  }
  if (version > MESSAGE_SCHEMA_VERSION) {
    throw new Error(`Unsupported message schema version: ${version}`);
  }
  return handlers[type](payload);
}

async function bootstrap() {
  // Keep popup launcher as the primary action-click surface.
  // Side panel is opened explicitly from popup/commands when needed.
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  captureBlobCache.clear();
  await clearSessionArchive();
  await setCaptureState({ ...CAPTURE_DEFAULT });
  await initEditorRuntimeState();
}

export function registerRuntimeListeners() {
  const onMessage = (request, _sender, sendResponse) => {
    guard('onMessage', () => handleMessage(request))
      .then((data) => sendResponse({ ok: true, data }))
      .catch((error) => sendResponse({ ok: false, error: toSerializableError(error) }));
    return true;
  };

  const onInstalled = (details) => {
    guard('onInstalled', bootstrap).catch(() => undefined);
    if (details?.reason === 'install') {
      chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') }).catch(() => undefined);
    }
  };

  const onStartup = () => {
    guard('onStartup', bootstrap).catch(() => undefined);
  };

  const onActivated = (activeInfo) => {
    guard('tabActivated', () => refreshTabContext(activeInfo.tabId)).catch(() => undefined);
  };

  const onUpdated = (tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete' || !tab.active) {
      return;
    }
    guard('tabUpdated', () => refreshTabContext(tabId)).catch(() => undefined);
  };

  const onDownloadChanged = (delta) => {
    if (!delta?.id || !delta?.state?.current) {
      return;
    }
    if (delta.state.current === 'complete' || delta.state.current === 'interrupted') {
      revokePendingDownloadObjectUrl(delta.id);
    }
  };

  chrome.runtime.onMessage.addListener(onMessage);
  chrome.runtime.onInstalled.addListener(onInstalled);
  if (chrome?.downloads?.onChanged?.addListener) {
    chrome.downloads.onChanged.addListener(onDownloadChanged);
  }
  chrome.runtime.onStartup.addListener(onStartup);
  chrome.tabs.onActivated.addListener(onActivated);
  chrome.tabs.onUpdated.addListener(onUpdated);

  return () => {
    chrome.runtime.onMessage.removeListener(onMessage);
    chrome.runtime.onInstalled.removeListener(onInstalled);
    if (chrome?.downloads?.onChanged?.removeListener) {
      chrome.downloads.onChanged.removeListener(onDownloadChanged);
    }
    chrome.runtime.onStartup.removeListener(onStartup);
    chrome.tabs.onActivated.removeListener(onActivated);
    chrome.tabs.onUpdated.removeListener(onUpdated);
    for (const controller of runtimeOperationControllers.values()) {
      controller.abort();
    }
    runtimeOperationControllers.clear();
  };
}

registerRuntimeListeners();
