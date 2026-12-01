import { test as base, expect } from "@playwright/test";

/**
 * Specs import `test` and `expect` from here, not from @playwright/test, so there is one place for shared setup.
 * Every test starts with a viewer the ranker knows nothing about: the profile lives in the browser's storage, and
 * Playwright gives each test a fresh browser context.
 */
export const test = base;
export { expect };
