export function resolveInkColor({ annotationStrokeColor, styleStrokeColor, fallback = '#FFFFFF' } = {}) {
  return String(annotationStrokeColor || styleStrokeColor || fallback);
}

export function buildCaptureInfoAnnotation({
  id,
  entityId,
  zIndex,
  text,
  x,
  y,
  textAlign = 'left',
  style = {},
  captureInfoFontSize = 14
} = {}) {
  const safeFontSize = Math.max(10, Number(captureInfoFontSize || 14));
  const safeLineHeight = Math.round(safeFontSize * 1.3);
  return {
    id,
    entityId,
    kind: 'text',
    layer: 'annotation',
    zIndex: Number(zIndex || 1),
    text: String(text || ''),
    x: Number(x || 0),
    y: Number(y || 0),
    textAlign,
    isNote: false,
    strokeColor: resolveInkColor({ styleStrokeColor: style.strokeColor }),
    fontFamily: String(style.fontFamily || 'Inter, Geist, system-ui, sans-serif'),
    fontSize: safeFontSize,
    lineHeight: safeLineHeight
  };
}
