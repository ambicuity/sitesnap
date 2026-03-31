export function normalizeRightAngle(rotationDeg) {
  const normalized = ((Number(rotationDeg) || 0) % 360 + 360) % 360;
  if (normalized < 45 || normalized >= 315) return 0;
  if (normalized < 135) return 90;
  if (normalized < 225) return 180;
  return 270;
}

export function getViewportSize(width, height, rotationDeg) {
  const rotation = normalizeRightAngle(rotationDeg);
  if (rotation === 90 || rotation === 270) {
    return { width: height, height: width };
  }
  return { width, height };
}

export function baseToViewportPoint(point, width, height, rotationDeg) {
  const x = Number(point?.x || 0);
  const y = Number(point?.y || 0);
  switch (normalizeRightAngle(rotationDeg)) {
    case 90:
      return { x: height - y, y: x };
    case 180:
      return { x: width - x, y: height - y };
    case 270:
      return { x: y, y: width - x };
    default:
      return { x, y };
  }
}

export function viewportToBasePoint(point, width, height, rotationDeg) {
  const x = Number(point?.x || 0);
  const y = Number(point?.y || 0);
  switch (normalizeRightAngle(rotationDeg)) {
    case 90:
      return { x: y, y: height - x };
    case 180:
      return { x: width - x, y: height - y };
    case 270:
      return { x: width - y, y: x };
    default:
      return { x, y };
  }
}

export function applyViewportRotation(ctx, width, height, rotationDeg) {
  switch (normalizeRightAngle(rotationDeg)) {
    case 90:
      ctx.translate(height, 0);
      ctx.rotate(Math.PI / 2);
      break;
    case 180:
      ctx.translate(width, height);
      ctx.rotate(Math.PI);
      break;
    case 270:
      ctx.translate(0, width);
      ctx.rotate(-Math.PI / 2);
      break;
    default:
      break;
  }
}
