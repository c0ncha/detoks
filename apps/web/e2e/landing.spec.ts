import { expect, test } from "./fixtures";
import { expectClipPlaying } from "./helpers";

const CHOICES = [
  ["Design your own", "user=you&ranker=detoks"],
  ["Typical feed", "user=you&ranker=baseline"],
  ["Bob", "user=bob&ranker=detoks"],
  ["Katie's kid", "user=katie-kid&ranker=detoks"],
  ["George", "user=george&ranker=detoks"],
] as const;

test("the first screen asks you to choose your algorithm", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Choose your algorithm" })).toBeVisible();
  for (const [name] of CHOICES) await expect(page.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
});

for (const [name, query] of CHOICES) {
  test(`one tap on ${name} goes straight to scrolling`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(new RegExp(`/feed\\?${query}`));
    await expectClipPlaying(page);
  });
}

test("each choice plays a clip from its own feed behind it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("a video[src]")).toHaveCount(CHOICES.length);
});

test.describe("on a laptop", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  test("you can also see two feeds side by side", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /side by side/ }).click();
    await expect(page).toHaveURL(/\/compare/);
  });
});
