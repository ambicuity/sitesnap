import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { mountSidepanel, renderSidepanel } from '../src/sidepanel/main.jsx';

describe('sidepanel entry', () => {
  it('mountSidepanel throws when root element is missing', () => {
    expect(() => mountSidepanel(null, vi.fn())).toThrow('Missing #app root element for sidepanel.');
  });

  it('mountSidepanel renders through injected createRoot implementation', () => {
    const render = vi.fn();
    const createRootImpl = vi.fn(() => ({ render }));
    const rootElement = {};
    const root = mountSidepanel(rootElement, createRootImpl);

    expect(createRootImpl).toHaveBeenCalledWith(rootElement);
    expect(render).toHaveBeenCalledTimes(1);
    expect(root).toEqual({ render });
  });

  it('renderSidepanel returns a React tree', () => {
    const tree = renderSidepanel();
    expect(tree).toBeTruthy();
  });

  it('sidepanel entry mounts launcher ui while workspace keeps editor app', () => {
    const sidepanelSource = fs.readFileSync(path.resolve(process.cwd(), 'src/sidepanel/main.jsx'), 'utf8');
    const workspaceSource = fs.readFileSync(path.resolve(process.cwd(), 'src/workspace/main.jsx'), 'utf8');

    expect(sidepanelSource.includes("LauncherApp surface=\"sidepanel\"")).toBe(true);
    expect(sidepanelSource.includes("import SidePanelApp from './App.jsx'")).toBe(false);
    expect(workspaceSource.includes("import SidePanelApp from '../sidepanel/App.jsx'")).toBe(true);
  });
});
