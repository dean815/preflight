import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * Testing Library only registers its own auto-cleanup when vitest `globals` is
 * enabled. It is not, so unmount explicitly.
 *
 * Without this, renders accumulate across tests in the same file and queries
 * start matching elements from a previous test — which fails as "found multiple
 * elements" and looks like a bad selector rather than a leaking DOM.
 */
afterEach(cleanup);
