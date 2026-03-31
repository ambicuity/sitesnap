import { describe, expect, it, vi } from 'vitest';
import { mountWorkspace, renderWorkspace } from '../src/workspace/main.jsx';

describe('workspace entry', () => {
  it('mountWorkspace throws when root element is missing', () => {
    expect(() => mountWorkspace(null, vi.fn())).toThrow('Missing #app root element for workspace.');
  });

  it('mountWorkspace renders through injected createRoot implementation', () => {
    const render = vi.fn();
    const createRootImpl = vi.fn(() => ({ render }));
    const rootElement = {};
    const root = mountWorkspace(rootElement, createRootImpl);

    expect(createRootImpl).toHaveBeenCalledWith(rootElement);
    expect(render).toHaveBeenCalledTimes(1);
    expect(root).toEqual({ render });
  });

  it('renderWorkspace returns a React tree', () => {
    const tree = renderWorkspace();
    expect(tree).toBeTruthy();
  });
});
