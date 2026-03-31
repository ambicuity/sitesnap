function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cloneImageData(imageData) {
  const cloned = new Uint8ClampedArray(imageData.data);
  if (typeof ImageData !== 'undefined') {
    return new ImageData(cloned, imageData.width, imageData.height);
  }
  return {
    data: cloned,
    width: imageData.width,
    height: imageData.height
  };
}

function pixelOffset(width, x, y) {
  return (y * width + x) * 4;
}

export function createEmptyMask(width, height) {
  return new Uint8ClampedArray(width * height);
}

export function maskFromRect(width, height, rect) {
  const mask = createEmptyMask(width, height);
  const x0 = clamp(Math.floor(rect.x), 0, width - 1);
  const y0 = clamp(Math.floor(rect.y), 0, height - 1);
  const x1 = clamp(Math.ceil(rect.x + rect.width), 0, width);
  const y1 = clamp(Math.ceil(rect.y + rect.height), 0, height);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      mask[y * width + x] = 255;
    }
  }
  return mask;
}

export function maskFromEllipse(width, height, rect) {
  const mask = createEmptyMask(width, height);
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const rx = Math.max(1, rect.width / 2);
  const ry = Math.max(1, rect.height / 2);
  const x0 = clamp(Math.floor(rect.x), 0, width - 1);
  const y0 = clamp(Math.floor(rect.y), 0, height - 1);
  const x1 = clamp(Math.ceil(rect.x + rect.width), 0, width);
  const y1 = clamp(Math.ceil(rect.y + rect.height), 0, height);
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) {
        mask[y * width + x] = 255;
      }
    }
  }
  return mask;
}

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-6) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

export function maskFromPolygon(width, height, points) {
  const mask = createEmptyMask(width, height);
  if (!Array.isArray(points) || points.length < 3) {
    return mask;
  }
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  minX = clamp(Math.floor(minX), 0, width - 1);
  minY = clamp(Math.floor(minY), 0, height - 1);
  maxX = clamp(Math.ceil(maxX), 0, width - 1);
  maxY = clamp(Math.ceil(maxY), 0, height - 1);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (pointInPolygon(x, y, points)) {
        mask[y * width + x] = 255;
      }
    }
  }
  return mask;
}

function colorDistance(data, width, x, y, baseColor) {
  const index = pixelOffset(width, x, y);
  const dr = data[index] - baseColor[0];
  const dg = data[index + 1] - baseColor[1];
  const db = data[index + 2] - baseColor[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function gradientScore(data, width, height, x, y) {
  const x2 = clamp(x + 1, 0, width - 1);
  const y2 = clamp(y + 1, 0, height - 1);
  const i1 = pixelOffset(width, x, y);
  const i2 = pixelOffset(width, x2, y);
  const i3 = pixelOffset(width, x, y2);
  const dx = Math.abs(data[i1] - data[i2]) + Math.abs(data[i1 + 1] - data[i2 + 1]) + Math.abs(data[i1 + 2] - data[i2 + 2]);
  const dy = Math.abs(data[i1] - data[i3]) + Math.abs(data[i1 + 1] - data[i3 + 1]) + Math.abs(data[i1 + 2] - data[i3 + 2]);
  return (dx + dy) / 2;
}

export function maskFromSmartLasso(imageData, seedX, seedY, options = {}) {
  const { width, height, data } = imageData;
  const tolerance = clamp(Number(options.tolerance || 36), 1, 255);
  const gradientStop = clamp(Number(options.gradientStop || 44), 1, 255);
  const downsample = clamp(Math.floor(Number(options.downsample || 1)), 1, 8);
  const sampledWidth = Math.max(1, Math.ceil(width / downsample));
  const sampledHeight = Math.max(1, Math.ceil(height / downsample));
  const sampledArea = sampledWidth * sampledHeight;
  const rawLimit = Number(options.maxVisited);
  const limit = Number.isFinite(rawLimit)
    ? clamp(Math.floor(rawLimit), 1, sampledArea)
    : Math.min(sampledArea, Math.floor((width * height * 0.45) / (downsample * downsample)));
  const timeBudgetMs = Math.max(0, Number(options.timeBudgetMs || 0));
  const startTime = (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();
  const mask = createEmptyMask(width, height);
  const visited = new Uint8Array(sampledArea);
  const queueX = [clamp(Math.floor(seedX / downsample), 0, sampledWidth - 1)];
  const queueY = [clamp(Math.floor(seedY / downsample), 0, sampledHeight - 1)];
  let queueHead = 0;

  const sampleX = clamp(queueX[0] * downsample, 0, width - 1);
  const sampleY = clamp(queueY[0] * downsample, 0, height - 1);
  const baseOffset = pixelOffset(width, sampleX, sampleY);
  const baseColor = [data[baseOffset], data[baseOffset + 1], data[baseOffset + 2]];
  let count = 0;

  while (queueHead < queueX.length && count < limit) {
    if (timeBudgetMs > 0 && count > 0 && (count & 1023) === 0) {
      const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
      if (now - startTime >= timeBudgetMs) {
        break;
      }
    }

    const x = queueX[queueHead];
    const y = queueY[queueHead];
    queueHead += 1;

    const visitedIndex = y * sampledWidth + x;
    if (visited[visitedIndex]) {
      continue;
    }
    visited[visitedIndex] = 1;

    const px = clamp(x * downsample, 0, width - 1);
    const py = clamp(y * downsample, 0, height - 1);
    const idx = py * width + px;

    if (colorDistance(data, width, px, py, baseColor) > tolerance) {
      continue;
    }
    if (gradientScore(data, width, height, px, py) > gradientStop) {
      continue;
    }

    if (downsample === 1) {
      mask[idx] = 255;
    } else {
      const x0 = px;
      const y0 = py;
      const x1 = Math.min(width, x0 + downsample);
      const y1 = Math.min(height, y0 + downsample);
      for (let yy = y0; yy < y1; yy += 1) {
        const row = yy * width;
        for (let xx = x0; xx < x1; xx += 1) {
          mask[row + xx] = 255;
        }
      }
    }
    count += 1;
    if (x > 0) { queueX.push(x - 1); queueY.push(y); }
    if (x < sampledWidth - 1) { queueX.push(x + 1); queueY.push(y); }
    if (y > 0) { queueX.push(x); queueY.push(y - 1); }
    if (y < sampledHeight - 1) { queueX.push(x); queueY.push(y + 1); }
  }

  return mask;
}

export function featherMask(mask, width, height, featherPx = 0) {
  const radius = Math.max(0, Math.min(8, Math.floor(featherPx)));
  if (!radius) {
    return mask;
  }
  const next = new Uint8ClampedArray(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let oy = -radius; oy <= radius; oy += 1) {
        const yy = y + oy;
        if (yy < 0 || yy >= height) continue;
        for (let ox = -radius; ox <= radius; ox += 1) {
          const xx = x + ox;
          if (xx < 0 || xx >= width) continue;
          sum += mask[yy * width + xx];
          count += 1;
        }
      }
      next[y * width + x] = Math.round(sum / Math.max(1, count));
    }
  }
  return next;
}

export function applyInstantAlpha(imageData, mask, threshold = 64, commit = false) {
  const next = cloneImageData(imageData);
  const alphaThreshold = clamp(Number(threshold), 1, 255);
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] >= alphaThreshold) {
      const pixel = i * 4;
      next.data[pixel + 3] = commit ? 0 : Math.min(next.data[pixel + 3], 80);
    }
  }
  return next;
}

export function applyColorAdjustments(imageData, adjustments = {}) {
  const next = cloneImageData(imageData);
  const brightness = clamp(Number(adjustments.brightness || 0), -100, 100);
  const contrast = clamp(Number(adjustments.contrast || 0), -100, 100);
  const saturation = clamp(Number(adjustments.saturation || 0), -100, 100);
  const temperature = clamp(Number(adjustments.temperature || 0), -100, 100);
  const b = brightness * 2.55;
  const c = (259 * (contrast + 255)) / (255 * (259 - contrast || 1));
  const s = 1 + saturation / 100;
  const tR = temperature > 0 ? temperature / 3 : 0;
  const tB = temperature < 0 ? Math.abs(temperature) / 3 : 0;

  for (let i = 0; i < next.data.length; i += 4) {
    let r = next.data[i];
    let g = next.data[i + 1];
    let b2 = next.data[i + 2];

    r = clamp(c * (r - 128) + 128 + b + tR, 0, 255);
    g = clamp(c * (g - 128) + 128 + b, 0, 255);
    b2 = clamp(c * (b2 - 128) + 128 + b + tB, 0, 255);

    const gray = (r + g + b2) / 3;
    r = clamp(gray + (r - gray) * s, 0, 255);
    g = clamp(gray + (g - gray) * s, 0, 255);
    b2 = clamp(gray + (b2 - gray) * s, 0, 255);

    next.data[i] = r;
    next.data[i + 1] = g;
    next.data[i + 2] = b2;
  }

  return next;
}

export function resizeImageData(imageData, width, height) {
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = imageData.width;
  sourceCanvas.height = imageData.height;
  const sctx = sourceCanvas.getContext('2d');
  sctx.putImageData(imageData, 0, 0);

  const targetCanvas = document.createElement('canvas');
  targetCanvas.width = Math.max(1, Math.floor(width));
  targetCanvas.height = Math.max(1, Math.floor(height));
  const tctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(sourceCanvas, 0, 0, targetCanvas.width, targetCanvas.height);
  return tctx.getImageData(0, 0, targetCanvas.width, targetCanvas.height);
}
