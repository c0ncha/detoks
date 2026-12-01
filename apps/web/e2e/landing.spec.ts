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

test("the typical feed stands apart, marked as what TikTok and Instagram do", async ({ page }) => {
  await page.goto("/");
  const group = page.getByRole("group", { name: "What you're used to" });
  await expect(group.getByRole("link")).toHaveCount(1);
  await expect(group.getByRole("img", { name: "TikTok" })).toBeVisible();
  await expect(group.getByRole("img", { name: "Instagram" })).toBeVisible();
  await expect(page.getByText(/not affiliated/i)).toBeVisible();
});

test("the homepage says what each action is worth, and how your settings change it", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("region", { name: "What your taps are worth" });
  const worth = async (what: string) => Number((await card.getByLabel(new RegExp(`^${what} on Detoks:`)).getAttribute("aria-label"))!.match(/([\d.]+) points/)![1]);
  await expect(card.getByLabel(/^Send on Detoks:/)).toBeVisible();
  expect(await worth("Send")).toBeGreaterThan(await worth("Comment"));
  expect(await worth("Comment")).toBeGreaterThan(await worth("Like"));
  const before = await worth("Watch it all");
  await card.getByRole("button", { name: "What I watch" }).click();
  expect(await worth("Watch it all")).toBeGreaterThan(before);
  await expect(card.getByLabel("Like on a typical feed: 0 points")).toBeVisible();
});
