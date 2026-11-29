import { test as base, expect } from "@playwright/test";
import { RANKER_PORT } from "./ports";

const RANKER = `http://localhost:${RANKER_PORT}`;

/**
 * Specs import `test` and `expect` from here, not from @playwright/test. Every test starts with viewers the
 * ranker knows nothing about: the API keeps each viewer's history, feedback and learning across sessions, so
 * without this a test would depend on which tests ran before it. (That's also why the suite runs one test at a
 * time: resetting a viewer mid-run would wipe another test's state.)
 */
export const test = base.extend<{ freshViewers: void }>({
  freshViewers: [async ({ request }, use) => {
    const personas: { user_id: string }[] = await (await request.get(`${RANKER}/personas`)).json();
    for (const p of personas) await request.delete(`${RANKER}/users/${p.user_id}/taste`);
    await use();
  }, { auto: true }],
});

export { expect };
