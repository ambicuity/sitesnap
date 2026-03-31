const DB_NAME = 'sitesnap-capture-archive';
const DB_VERSION = 1;
const CHUNK_STORE = 'chunks';
const SESSION_INDEX = 'sessionId';

const memoryFallback = new Map();

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined';
}

function isFiniteNumber(value) {
  const num = Number(value);
  return Number.isFinite(num);
}

function normalizeChunk(chunk = {}, fallbackIndex = 0) {
  const index = isFiniteNumber(chunk.index) ? Number(chunk.index) : Number(fallbackIndex);
  const x = isFiniteNumber(chunk.x) ? Number(chunk.x) : 0;
  const y = isFiniteNumber(chunk.y) ? Number(chunk.y) : 0;
  const dataUrl = typeof chunk.dataUrl === 'string' ? chunk.dataUrl : '';
  const clip = chunk?.clip && typeof chunk.clip === 'object' ? {
    x: isFiniteNumber(chunk.clip.x) ? Number(chunk.clip.x) : 0,
    y: isFiniteNumber(chunk.clip.y) ? Number(chunk.clip.y) : 0,
    width: isFiniteNumber(chunk.clip.width) ? Number(chunk.clip.width) : 0,
    height: isFiniteNumber(chunk.clip.height) ? Number(chunk.clip.height) : 0
  } : null;
  const capture = chunk?.capture && typeof chunk.capture === 'object' ? {
    x: isFiniteNumber(chunk.capture.x) ? Number(chunk.capture.x) : 0,
    y: isFiniteNumber(chunk.capture.y) ? Number(chunk.capture.y) : 0,
    width: isFiniteNumber(chunk.capture.width) ? Number(chunk.capture.width) : 0,
    height: isFiniteNumber(chunk.capture.height) ? Number(chunk.capture.height) : 0
  } : null;
  const isMain = Boolean(chunk?.isMain);
  const isTopOfElt = Boolean(chunk?.isTopOfElt);
  return { index, x, y, dataUrl, clip, capture, isMain, isTopOfElt };
}

function toChunkRefs(chunks = []) {
  return chunks.map((chunk, idx) => {
    const normalized = normalizeChunk(chunk, idx);
    return {
      index: normalized.index,
      x: normalized.x,
      y: normalized.y,
      clip: normalized.clip,
      capture: normalized.capture,
      isMain: normalized.isMain,
      isTopOfElt: normalized.isTopOfElt
    };
  });
}

let dbPromise = null;

function reqAsPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
  });
}

async function openDb() {
  if (!hasIndexedDb()) {
    return null;
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(CHUNK_STORE)) {
          const store = db.createObjectStore(CHUNK_STORE, { keyPath: ['sessionId', 'index'] });
          store.createIndex(SESSION_INDEX, SESSION_INDEX, { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Failed to open capture archive.'));
    });
  }
  return dbPromise;
}

async function deleteBySessionFromStore(store, sessionId) {
  const index = store.index(SESSION_INDEX);
  const range = IDBKeyRange.only(sessionId);
  const cursorReq = index.openCursor(range);
  await new Promise((resolve, reject) => {
    cursorReq.onsuccess = (event) => {
      const cursor = event.target?.result;
      if (!cursor) {
        resolve();
        return;
      }
      cursor.delete();
      cursor.continue();
    };
    cursorReq.onerror = () => reject(cursorReq.error || new Error('Failed to prune archived chunks.'));
  });
}

function sanitizeChunkRows(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((chunk, idx) => normalizeChunk(chunk, idx))
    .filter((chunk) => chunk.dataUrl.length > 0)
    .sort((a, b) => a.index - b.index);
}

export async function saveCaptureChunks(sessionId, chunks = []) {
  if (!sessionId) {
    throw new Error('sessionId is required.');
  }
  const sanitized = sanitizeChunkRows(chunks);
  if (!sanitized.length) {
    throw new Error('Cannot archive an empty capture.');
  }

  if (!hasIndexedDb()) {
    memoryFallback.set(sessionId, sanitized);
    return toChunkRefs(sanitized);
  }

  const db = await openDb();
  const tx = db.transaction(CHUNK_STORE, 'readwrite');
  const store = tx.objectStore(CHUNK_STORE);
  await deleteBySessionFromStore(store, sessionId);
  for (const chunk of sanitized) {
    store.put({
      sessionId,
      index: chunk.index,
      x: chunk.x,
      y: chunk.y,
      dataUrl: chunk.dataUrl,
      clip: chunk.clip || null,
      capture: chunk.capture || null,
      isMain: chunk.isMain === true,
      isTopOfElt: chunk.isTopOfElt === true
    });
  }
  await txDone(tx);
  return toChunkRefs(sanitized);
}

export async function loadCaptureChunks(sessionId) {
  if (!sessionId) {
    return [];
  }

  if (!hasIndexedDb()) {
    return sanitizeChunkRows(memoryFallback.get(sessionId) || []);
  }

  const db = await openDb();
  const tx = db.transaction(CHUNK_STORE, 'readonly');
  const store = tx.objectStore(CHUNK_STORE);
  const index = store.index(SESSION_INDEX);
  const range = IDBKeyRange.only(sessionId);
  const rows = await reqAsPromise(index.getAll(range));
  await txDone(tx);
  return sanitizeChunkRows(rows);
}

export async function hasCaptureChunks(sessionId) {
  if (!sessionId) {
    return false;
  }
  if (!hasIndexedDb()) {
    return sanitizeChunkRows(memoryFallback.get(sessionId) || []).length > 0;
  }
  const db = await openDb();
  const tx = db.transaction(CHUNK_STORE, 'readonly');
  const store = tx.objectStore(CHUNK_STORE);
  const index = store.index(SESSION_INDEX);
  const count = await reqAsPromise(index.count(IDBKeyRange.only(sessionId)));
  await txDone(tx);
  return Number(count || 0) > 0;
}

export async function deleteCaptureChunks(sessionId) {
  if (!sessionId) {
    return;
  }
  if (!hasIndexedDb()) {
    memoryFallback.delete(sessionId);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(CHUNK_STORE, 'readwrite');
  const store = tx.objectStore(CHUNK_STORE);
  await deleteBySessionFromStore(store, sessionId);
  await txDone(tx);
}

export async function clearSessionArchive() {
  if (!hasIndexedDb()) {
    memoryFallback.clear();
    return;
  }
  const db = await openDb();
  const tx = db.transaction(CHUNK_STORE, 'readwrite');
  tx.objectStore(CHUNK_STORE).clear();
  await txDone(tx);
}
