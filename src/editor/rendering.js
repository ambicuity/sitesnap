function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeRect(a, b, width, height) {
  const x1 = clamp(Math.min(a.x, b.x), 0, width);
  const y1 = clamp(Math.min(a.y, b.y), 0, height);
  const x2 = clamp(Math.max(a.x, b.x), 0, width);
  const y2 = clamp(Math.max(a.y, b.y), 0, height);
  return {
    x: x1,
    y: y1,
    width: Math.max(1, x2 - x1),
    height: Math.max(1, y2 - y1)
  };
}

export function getEffectiveCrop(editorState, width, height) {
  const crop = editorState?.crop;
  if (!crop) {
    return { x: 0, y: 0, width, height };
  }
  const x = clamp(Math.floor(crop.x || 0), 0, Math.max(0, width - 1));
  const y = clamp(Math.floor(crop.y || 0), 0, Math.max(0, height - 1));
  const safeWidth = clamp(Math.floor(crop.width || width), 1, Math.max(1, width - x));
  const safeHeight = clamp(Math.floor(crop.height || height), 1, Math.max(1, height - y));
  return { x, y, width: safeWidth, height: safeHeight };
}

export const HIGHLIGHT_STYLE = Object.freeze({
  fillColor: 'rgba(255, 228, 84, 0.24)',
  secondPassColor: 'rgba(255, 242, 148, 0.12)',
  strokeColor: 'rgba(255, 224, 110, 0.55)',
  strokeWidth: 1
});

export const TEXT_STYLE_DEFAULTS = Object.freeze({
  fontFamily: 'Inter, system-ui, sans-serif',
  fontSize: 14,
  lineHeightRatio: 1.3,
  color: 'rgba(229, 242, 255, 0.98)'
});

export const SELECTION_PREVIEW_STYLE = Object.freeze({
  strokeColor: '#80ff72',
  lineWidth: 2,
  dash: [5, 5]
});

export function pixelateImageDataRegion(imageData, rect, blockSize = 10) {
  const width = Number(imageData?.width || 0);
  const height = Number(imageData?.height || 0);
  const data = imageData?.data;
  if (!width || !height || !data?.length) {
    return imageData;
  }
  const xStart = clamp(Math.floor(rect.x || 0), 0, width - 1);
  const yStart = clamp(Math.floor(rect.y || 0), 0, height - 1);
  const xEnd = clamp(Math.ceil(xStart + (rect.width || 0)), xStart + 1, width);
  const yEnd = clamp(Math.ceil(yStart + (rect.height || 0)), yStart + 1, height);
  const block = Math.max(2, Math.floor(blockSize));

  for (let by = yStart; by < yEnd; by += block) {
    for (let bx = xStart; bx < xEnd; bx += block) {
      const blockRight = Math.min(xEnd, bx + block);
      const blockBottom = Math.min(yEnd, by + block);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let count = 0;

      for (let y = by; y < blockBottom; y += 1) {
        for (let x = bx; x < blockRight; x += 1) {
          const i = (y * width + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          a += data[i + 3];
          count += 1;
        }
      }
      if (!count) continue;

      const avgR = Math.round(r / count);
      const avgG = Math.round(g / count);
      const avgB = Math.round(b / count);
      const avgA = Math.round(a / count);
      for (let y = by; y < blockBottom; y += 1) {
        for (let x = bx; x < blockRight; x += 1) {
          const i = (y * width + x) * 4;
          data[i] = avgR;
          data[i + 1] = avgG;
          data[i + 2] = avgB;
          data[i + 3] = avgA;
        }
      }
    }
  }
  return imageData;
}

function drawBlurAnnotation(ctx, payload) {
  const x = Math.floor(payload.x || 0);
  const y = Math.floor(payload.y || 0);
  const width = Math.max(1, Math.floor(payload.width || 1));
  const height = Math.max(1, Math.floor(payload.height || 1));
  const pixels = ctx.getImageData(x, y, width, height);
  const block = Math.max(6, Math.round(Math.min(width, height) / 16));
  pixelateImageDataRegion(pixels, { x: 0, y: 0, width, height }, block);
  ctx.putImageData(pixels, x, y);
  ctx.fillStyle = 'rgba(8, 14, 26, 0.12)';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = 'rgba(194, 214, 240, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, width - 1), Math.max(0, height - 1));
}

function drawHighlightAnnotation(ctx, payload) {
  const x = Math.floor(payload.x || 0);
  const y = Math.floor(payload.y || 0);
  const width = Math.max(1, Math.floor(payload.width || 1));
  const height = Math.max(1, Math.floor(payload.height || 1));
  ctx.fillStyle = HIGHLIGHT_STYLE.fillColor;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = HIGHLIGHT_STYLE.secondPassColor;
  ctx.fillRect(x, y + Math.floor(height * 0.1), width, Math.max(1, Math.floor(height * 0.8)));
  ctx.strokeStyle = HIGHLIGHT_STYLE.strokeColor;
  ctx.lineWidth = HIGHLIGHT_STYLE.strokeWidth;
  ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, width - 1), Math.max(0, height - 1));
}

function drawTextAnnotation(ctx, payload) {
  const text = String(payload.text || '');
  if (!text.trim()) return;
  const lines = text.split('\n');
  const fontSize = Math.max(10, Number(payload.fontSize || TEXT_STYLE_DEFAULTS.fontSize));
  const lineHeight = Math.max(12, Number(payload.lineHeight || Math.round(fontSize * TEXT_STYLE_DEFAULTS.lineHeightRatio)));
  ctx.fillStyle = payload.color || TEXT_STYLE_DEFAULTS.color;
  ctx.font = `${fontSize}px ${payload.fontFamily || TEXT_STYLE_DEFAULTS.fontFamily}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = ['left', 'center', 'right'].includes(payload.textAlign) ? payload.textAlign : 'left';
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], Number(payload.x || 0), Number(payload.y || 0) + (i * lineHeight));
  }
}

export function computeTextLineHeight(fontSize, ratio = TEXT_STYLE_DEFAULTS.lineHeightRatio) {
  return Math.max(12, Math.round(Math.max(10, Number(fontSize || TEXT_STYLE_DEFAULTS.fontSize)) * ratio));
}

export function drawSelectionPreviewRect(ctx, previewRect, cropRect, style = SELECTION_PREVIEW_STYLE) {
  if (!ctx || !previewRect || !cropRect) {
    return false;
  }
  const width = Math.max(1, Math.floor(previewRect.width || 0));
  const height = Math.max(1, Math.floor(previewRect.height || 0));
  const x = Math.floor((previewRect.x || 0) - (cropRect.x || 0));
  const y = Math.floor((previewRect.y || 0) - (cropRect.y || 0));
  if (x >= cropRect.width || y >= cropRect.height || x + width <= 0 || y + height <= 0) {
    return false;
  }

  const insetX = x + 0.5;
  const insetY = y + 0.5;
  const insetW = Math.max(0, width - 1);
  const insetH = Math.max(0, height - 1);
  ctx.strokeStyle = style.strokeColor;
  ctx.lineWidth = style.lineWidth;
  ctx.setLineDash(style.dash);
  ctx.strokeRect(insetX, insetY, insetW, insetH);
  ctx.setLineDash([]);
  return true;
}

export function drawAnnotation(ctx, annotation) {
  if (!annotation?.payload) return;
  if (annotation.type === 'highlight') {
    drawHighlightAnnotation(ctx, annotation.payload);
    return;
  }
  if (annotation.type === 'blur') {
    drawBlurAnnotation(ctx, annotation.payload);
    return;
  }
  if (annotation.type === 'text') {
    drawTextAnnotation(ctx, annotation.payload);
  }
}

export function drawWatermarkFooter(ctx, canvas, sourceUrl, timestamp = Date.now()) {
  const label = `${sourceUrl}  |  ${new Date(timestamp).toLocaleString()}`;
  ctx.fillStyle = 'rgba(6, 10, 18, 0.72)';
  ctx.fillRect(0, canvas.height - 40, canvas.width, 40);
  ctx.fillStyle = '#d9ecff';
  ctx.font = '500 15px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(label, 16, canvas.height - 14);
}
