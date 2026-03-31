import { computeStitchLayout } from './capture-planner.js';

function asFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeRect(rect) {
  return {
    x: asFiniteNumber(rect?.x, 0),
    y: asFiniteNumber(rect?.y, 0),
    width: Math.max(1, Math.floor(asFiniteNumber(rect?.width, 1))),
    height: Math.max(1, Math.floor(asFiniteNumber(rect?.height, 1)))
  };
}

function frameHasGfpSemantics(frame) {
  return Boolean(frame?.clip && frame?.capture);
}

function hasValidGfpRects(frame) {
  const clip = frame?.clip;
  const capture = frame?.capture;
  const fields = ['x', 'y', 'width', 'height'];
  if (!clip || !capture) return false;
  const clipFinite = fields.every((k) => Number.isFinite(Number(clip[k])));
  const captureFinite = fields.every((k) => Number.isFinite(Number(capture[k])));
  if (!clipFinite || !captureFinite) return false;
  return Number(clip.width) > 0 && Number(clip.height) > 0
    && Number(capture.width) > 0 && Number(capture.height) > 0;
}

function inferScaleFromFirstImage(metrics = {}, image) {
  const viewportWidth = Math.max(1, Math.floor(asFiniteNumber(metrics.viewportWidth, image.width || 1)));
  return Math.max(0.1, asFiniteNumber(image.width, 1) / viewportWidth);
}

function computeCanvasSizeForGfp(result, scale) {
  const chunks = Array.isArray(result?.chunks) ? result.chunks : [];
  let derivedWidth = 1;
  let derivedHeight = 1;
  for (const frame of chunks) {
    if (!frameHasGfpSemantics(frame)) continue;
    const clip = normalizeRect(frame.clip);
    const capture = normalizeRect(frame.capture);
    const frameX = asFiniteNumber(frame.x, 0);
    const frameY = asFiniteNumber(frame.y, 0);

    // reference paints at: (scroll + capture) with mask size from clip (not capture).
    const paintX = frameX + capture.x;
    const paintY = frameY + capture.y;
    const right = Math.floor((paintX + clip.width) * scale);
    const bottom = Math.floor((paintY + clip.height) * scale);
    derivedWidth = Math.max(derivedWidth, right);
    derivedHeight = Math.max(derivedHeight, bottom);
  }

  return {
    width: Math.max(1, derivedWidth),
    height: Math.max(1, derivedHeight)
  };
}

function getDominantColorFromRegion(ctx, rect) {
  const safeRect = {
    x: Math.max(0, Math.floor(rect.x)),
    y: Math.max(0, Math.floor(rect.y)),
    width: Math.max(1, Math.floor(rect.width)),
    height: Math.max(1, Math.floor(rect.height))
  };
  const image = ctx.getImageData(safeRect.x, safeRect.y, safeRect.width, safeRect.height);
  const counts = new Map();
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3] !== 255) continue;
    const key = (image.data[i] << 16) + (image.data[i + 1] << 8) + image.data[i + 2];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let bestKey = null;
  let bestCount = 0;
  counts.forEach((count, key) => {
    if (count > bestCount) {
      bestCount = count;
      bestKey = key;
    }
  });
  if (bestKey == null) return null;
  const b = bestKey & 255;
  const g = (bestKey >> 8) & 255;
  const r = (bestKey >> 16) & 255;
  return `rgb(${r}, ${g}, ${b})`;
}

async function decodeChunkImages(result) {
  const chunks = Array.isArray(result?.chunks) ? result.chunks : [];
  const decoded = [];
  for (const chunk of chunks) {
    if (!chunk?.dataUrl) continue;
    const image = new Image();
    image.src = chunk.dataUrl;
    await image.decode();
    decoded.push({ ...chunk, image });
  }
  return decoded;
}

function composeLegacy(result, decoded) {
  const sourceWidth = Math.max(1, decoded[0].image.width);
  const sourceHeight = Math.max(1, decoded[0].image.height);
  const layout = computeStitchLayout({
    metrics: result?.metrics || {},
    chunks: decoded.map((item) => ({ x: asFiniteNumber(item.x, 0), y: asFiniteNumber(item.y, 0) })),
    sourceWidth,
    sourceHeight
  });
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  const imageByPoint = new Map(decoded.map((item) => [`${asFiniteNumber(item.x, 0)}:${asFiniteNumber(item.y, 0)}`, item.image]));
  for (const frame of layout.frames) {
    const image = imageByPoint.get(`${frame.x}:${frame.y}`)
      || imageByPoint.get(`${frame.sourceX}:${frame.sourceY}`);
    if (!image) continue;
    ctx.drawImage(
      image,
      frame.srcX, frame.srcY,
      Math.max(1, Math.min(image.width - frame.srcX, frame.srcWidth)),
      Math.max(1, Math.min(image.height - frame.srcY, frame.srcHeight)),
      frame.dstX, frame.dstY,
      frame.dstWidth, frame.dstHeight
    );
  }
  return canvas;
}

function composeGfp(result, decoded) {
  const metrics = result?.metrics || {};
  const scale = inferScaleFromFirstImage(metrics, decoded[0].image);
  const canvasSize = computeCanvasSizeForGfp(result, scale);
  const canvas = document.createElement('canvas');
  canvas.width = canvasSize.width;
  canvas.height = canvasSize.height;
  // bg-region dominant-color sampling performs multiple readbacks.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const bg = typeof result?.canvasBg === 'string' ? result.canvasBg : null;
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  for (const frame of decoded) {
    if (!frameHasGfpSemantics(frame)) continue;
    const clip = normalizeRect(frame.clip);
    const capture = normalizeRect(frame.capture);
    const frameX = asFiniteNumber(frame.x, 0);
    const frameY = asFiniteNumber(frame.y, 0);

    // reference draw math:
    // paint position = (scroll + capture)
    // mask size = clip width/height
    // source offset = paint - clip
    const paintX = frameX + capture.x;
    const paintY = frameY + capture.y;
    const scaledPaintX = Math.floor(paintX * scale);
    const scaledPaintY = Math.floor(paintY * scale);
    const scaledMaskW = Math.max(1, Math.floor(clip.width * scale));
    const scaledMaskH = Math.max(1, Math.floor(clip.height * scale));

    const scaledDrawX = Math.floor((paintX - clip.x) * scale);
    const scaledDrawY = Math.floor((paintY - clip.y) * scale);

    ctx.save();
    ctx.beginPath();
    ctx.rect(scaledPaintX, scaledPaintY, scaledMaskW, scaledMaskH);
    ctx.clip();
    ctx.drawImage(frame.image, scaledDrawX, scaledDrawY);
    ctx.restore();
  }

  const bgRegions = Array.isArray(result?.bgRegions) ? result.bgRegions : [];
  for (const region of bgRegions) {
    if (!region?.sample || !region?.fill) continue;
    const rawSample = {
      x: asFiniteNumber(region.sample.x, 0),
      y: asFiniteNumber(region.sample.y, 0),
      width: asFiniteNumber(region.sample.width, 0),
      height: asFiniteNumber(region.sample.height, 0)
    };
    const rawFill = {
      x: asFiniteNumber(region.fill.x, 0),
      y: asFiniteNumber(region.fill.y, 0),
      width: asFiniteNumber(region.fill.width, 0),
      height: asFiniteNumber(region.fill.height, 0)
    };
    if (rawSample.width <= 0 || rawSample.height <= 0 || rawFill.width <= 0 || rawFill.height <= 0) {
      continue;
    }
    const scaledSample = {
      x: clamp(Math.floor(rawSample.x * scale), 0, canvas.width - 1),
      y: clamp(Math.floor(rawSample.y * scale), 0, canvas.height - 1),
      width: clamp(Math.floor(rawSample.width * scale), 1, canvas.width),
      height: clamp(Math.floor(rawSample.height * scale), 1, canvas.height)
    };
    if (scaledSample.x + scaledSample.width > canvas.width) {
      scaledSample.width = canvas.width - scaledSample.x;
    }
    if (scaledSample.y + scaledSample.height > canvas.height) {
      scaledSample.height = canvas.height - scaledSample.y;
    }
    const color = getDominantColorFromRegion(ctx, scaledSample);
    if (!color) continue;
    const scaledFill = {
      x: clamp(Math.floor(rawFill.x * scale), 0, canvas.width - 1),
      y: clamp(Math.floor(rawFill.y * scale), 0, canvas.height - 1),
      width: clamp(Math.floor(rawFill.width * scale), 1, canvas.width),
      height: clamp(Math.floor(rawFill.height * scale), 1, canvas.height)
    };
    if (scaledFill.x + scaledFill.width > canvas.width) {
      scaledFill.width = canvas.width - scaledFill.x;
    }
    if (scaledFill.y + scaledFill.height > canvas.height) {
      scaledFill.height = canvas.height - scaledFill.y;
    }
    ctx.fillStyle = color;
    ctx.fillRect(scaledFill.x, scaledFill.y, scaledFill.width, scaledFill.height);
  }

  return canvas;
}

export function isGfpCaptureSchema(result) {
  return Number(result?.schemaVersion) >= 2;
}

export async function composeCaptureToCanvas(result, options = {}) {
  const decoded = await decodeChunkImages(result);
  if (!decoded.length) {
    throw new Error('No valid image chunks found.');
  }
  const preferGfp = options.forceLegacy !== true && isGfpCaptureSchema(result);
  if (!preferGfp) {
    return composeLegacy(result, decoded);
  }
  const missingFrameMetadata = decoded.some((frame) => !frameHasGfpSemantics(frame));
  if (missingFrameMetadata) {
    throw new Error('Capture uses schemaVersion=2 but frame crop metadata is missing.');
  }
  const invalidRects = decoded.some((frame) => !hasValidGfpRects(frame));
  if (invalidRects) {
    throw new Error('Capture uses schemaVersion=2 but clip/capture rects are invalid. Re-capture required.');
  }
  return composeGfp(result, decoded);
}
