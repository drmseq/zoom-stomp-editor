import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

// jsdom lacks a few browser APIs that dnd-kit and the UI touch.
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= RO as unknown as typeof ResizeObserver;
if (!('PointerEvent' in globalThis))
  (globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = MouseEvent;
Element.prototype.scrollIntoView ??= function () {};

import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
afterEach(() => cleanup());
