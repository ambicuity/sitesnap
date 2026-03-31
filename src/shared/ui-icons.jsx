import iconArrowBackUp from '@tabler/icons/outline/arrow-back-up.svg?raw';
import iconArrowForwardUp from '@tabler/icons/outline/arrow-forward-up.svg?raw';
import iconAdjustments from '@tabler/icons/outline/adjustments.svg?raw';
import iconBlur from '@tabler/icons/outline/blur.svg?raw';
import iconBook from '@tabler/icons/outline/book.svg?raw';
import iconCamera from '@tabler/icons/outline/camera.svg?raw';
import iconCircle from '@tabler/icons/outline/circle.svg?raw';
import iconClearAll from '@tabler/icons/outline/clear-all.svg?raw';
import iconClipboard from '@tabler/icons/outline/clipboard.svg?raw';
import iconCoffee from '@tabler/icons/outline/coffee.svg?raw';
import iconCrop from '@tabler/icons/outline/crop.svg?raw';
import iconDeviceDesktop from '@tabler/icons/outline/device-desktop.svg?raw';
import iconDownload from '@tabler/icons/outline/download.svg?raw';
import iconDropletCheck from '@tabler/icons/outline/droplet-check.svg?raw';
import iconDroplet from '@tabler/icons/outline/droplet.svg?raw';
import iconEdit from '@tabler/icons/outline/edit.svg?raw';
import iconFileTypePdf from '@tabler/icons/outline/file-type-pdf.svg?raw';
import iconFileTypePng from '@tabler/icons/outline/file-type-png.svg?raw';
import iconHandStop from '@tabler/icons/outline/hand-stop.svg?raw';
import iconHighlight from '@tabler/icons/outline/highlight.svg?raw';
import iconInfoCircle from '@tabler/icons/outline/info-circle.svg?raw';
import iconLasso from '@tabler/icons/outline/lasso.svg?raw';
import iconLayoutGrid from '@tabler/icons/outline/layout-grid.svg?raw';
import iconLayoutSidebar from '@tabler/icons/outline/layout-sidebar.svg?raw';
import iconLetterT from '@tabler/icons/outline/letter-t.svg?raw';
import iconNote from '@tabler/icons/outline/note.svg?raw';
import iconMoon from '@tabler/icons/outline/moon.svg?raw';
import iconRefresh from '@tabler/icons/outline/refresh.svg?raw';
import iconResize from '@tabler/icons/outline/resize.svg?raw';
import iconRotateClockwise from '@tabler/icons/outline/rotate-clockwise-2.svg?raw';
import iconSettings from '@tabler/icons/outline/settings.svg?raw';
import iconSelect from '@tabler/icons/outline/select.svg?raw';
import iconShape from '@tabler/icons/outline/shape.svg?raw';
import iconShield from '@tabler/icons/outline/shield.svg?raw';
import iconSignature from '@tabler/icons/outline/signature.svg?raw';
import iconTrash from '@tabler/icons/outline/trash.svg?raw';
import iconTrashX from '@tabler/icons/outline/trash-x.svg?raw';
import iconSun from '@tabler/icons/outline/sun.svg?raw';
import iconWand from '@tabler/icons/outline/wand.svg?raw';
import iconWorld from '@tabler/icons/outline/world.svg?raw';

const ICON_SVG = {
  sitesnap: iconCamera,
  crop: iconCrop,
  'device-desktop': iconDeviceDesktop,
  blur: iconBlur,
  book: iconBook,
  highlight: iconHighlight,
  'info-circle': iconInfoCircle,
  text: iconLetterT,
  undo: iconArrowBackUp,
  redo: iconArrowForwardUp,
  adjustments: iconAdjustments,
  circle: iconCircle,
  clear: iconClearAll,
  droplet: iconDroplet,
  'hand-stop': iconHandStop,
  watermark: iconDropletCheck,
  png: iconFileTypePng,
  pdf: iconFileTypePdf,
  lasso: iconLasso,
  camera: iconCamera,
  grid: iconLayoutGrid,
  sidebar: iconLayoutSidebar,
  edit: iconEdit,
  note: iconNote,
  moon: iconMoon,
  resize: iconResize,
  select: iconSelect,
  shape: iconShape,
  shield: iconShield,
  signature: iconSignature,
  globe: iconWorld,
  download: iconDownload,
  trash: iconTrash,
  clipboard: iconClipboard,
  coffee: iconCoffee,
  refresh: iconRefresh,
  rotate: iconRotateClockwise,
  settings: iconSettings,
  discard: iconTrashX,
  sun: iconSun,
  wand: iconWand,
};

const DEFAULT_ICON = 'sitesnap';
const SAFE_FALLBACK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="14" height="14" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg>';
const SVG_TAG_PATTERN = /<svg[\s>]/i;

export const ICON_NAMES = Object.freeze(Object.keys(ICON_SVG));

export function isKnownIconName(name) {
  return Object.prototype.hasOwnProperty.call(ICON_SVG, name);
}

function escapeAttr(value = '') {
  return String(value).replace(/"/g, '&quot;');
}

function normalizeRawSvg(rawSvg) {
  const value = typeof rawSvg === 'string' ? rawSvg : '';
  return SVG_TAG_PATTERN.test(value) ? value : SAFE_FALLBACK_SVG;
}

function mergeClassName(svg, className) {
  if (!className) return svg;
  const safeClass = escapeAttr(className);
  if (/class="[^"]*"/.test(svg)) {
    return svg.replace(/class="([^"]*)"/, (_, existingClass) => `class="${existingClass} ${safeClass}"`);
  }
  return svg.replace('<svg', `<svg class="${safeClass}"`);
}

function applySize(svg, size) {
  const safeSize = Number(size) > 0 ? Number(size) : 14;
  let output = svg;
  output = /width="[^"]*"/.test(output)
    ? output.replace(/width="[^"]*"/, `width="${safeSize}"`)
    : output.replace('<svg', `<svg width="${safeSize}"`);
  output = /height="[^"]*"/.test(output)
    ? output.replace(/height="[^"]*"/, `height="${safeSize}"`)
    : output.replace('<svg', `<svg height="${safeSize}"`);
  return output;
}

function applyAriaHidden(svg) {
  return /aria-hidden=/.test(svg) ? svg : svg.replace('<svg', '<svg aria-hidden="true"');
}

export function renderIconSvg(name, options = {}) {
  try {
    const iconName = isKnownIconName(name) ? name : DEFAULT_ICON;
    const candidateRawSvg = Object.prototype.hasOwnProperty.call(options, 'rawSvgOverride')
      ? options.rawSvgOverride
      : ICON_SVG[iconName];
    const rawSvg = normalizeRawSvg(candidateRawSvg);
    const withClass = mergeClassName(rawSvg, options.className || '');
    const withSize = applySize(withClass, options.size ?? 14);
    return applyAriaHidden(withSize);
  } catch {
    const withClass = mergeClassName(SAFE_FALLBACK_SVG, options.className || '');
    const withSize = applySize(withClass, options.size ?? 14);
    return applyAriaHidden(withSize);
  }
}

export function IconGlyph({ name, size = 14, className = '' }) {
  const wrapperClassName = ['sp-menu-icon', className].filter(Boolean).join(' ');
  let markup = '';
  try {
    markup = renderIconSvg(name, { size, className: 'sp-menu-icon-svg' });
  } catch {
    markup = renderIconSvg(DEFAULT_ICON, { size, className: 'sp-menu-icon-svg' });
  }
  return (
    <span
      className={wrapperClassName}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
