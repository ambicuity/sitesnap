const DEFAULT_TOOL = 'crop';
const SUPPORTED_TOOLS = new Set(['crop', 'blur', 'highlight', 'text']);

export function normalizeEditorTool(tool) {
  return SUPPORTED_TOOLS.has(tool) ? tool : DEFAULT_TOOL;
}

export function resolveToolButton(target) {
  if (!target || typeof target.closest !== 'function') {
    return null;
  }
  const button = target.closest('button');
  if (!button || !button.classList?.contains('js-tool')) {
    return null;
  }
  return button;
}

export function applyToolButtonState(container, activeTool) {
  const tool = normalizeEditorTool(activeTool);
  const buttons = container?.querySelectorAll?.('.js-tool') || [];
  buttons.forEach((button) => {
    const isActive = button.dataset.tool === tool;
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    button.classList.toggle('sp-menu-btn--active', isActive);
  });
  return tool;
}

export function formatActiveToolLabel(tool) {
  return `ACTIVE TOOL: ${normalizeEditorTool(tool).toUpperCase()}`;
}
