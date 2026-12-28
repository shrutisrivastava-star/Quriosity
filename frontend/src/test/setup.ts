import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Parallel jsdom + axe-core workers can exceed the 1000ms default waitFor timeout under CPU contention.
configure({ asyncUtilTimeout: 3000 });

if (typeof window !== 'undefined') {
  window.scrollTo = () => {};
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub;
}

afterEach(() => {
  cleanup();
});
