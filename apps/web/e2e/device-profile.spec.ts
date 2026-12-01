import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function onScreen(page: Page) {
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  const topic = (await card.getByLabel(/^Topic: /).getAttribute("aria-label"))!.replace("Topic: ", "");
  return { card, topic };
}

async function hideTopicOnScreen(page: Page) {
  const { card, topic } = await onScreen(page);
  await card.getByRole("button", { name: "Not for me" }).click();
  await page.getByRole("dialog", { name: "Not for me" }).getByRole("button", { name: "No videos like this" }).click();
  await expect(page.getByRole("status")).toContainText(`You won't see ${topic} videos.`);
  await page.getByRole("button", { name: "Done" }).click();
  return topic;
}

/** Topics the app has lined up after the clip on screen. */
async function upcoming(page: Page) {
  const at = await playingCard(page);
  return page.evaluate((i) => [...document.querySelectorAll<HTMLElement>("[data-index]")]
    .filter((el) => Number(el.dataset.index) > i)
    .flatMap((el) => el.querySelector('[aria-label^="Topic: "]')?.getAttribute("aria-label") ?? []), at);
}

test("a like re-picks the clips the viewer hasn't reached, before they swipe", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const sent = page.waitForRequest((r) => r.url().endsWith("/feed") && r.method() === "POST"
    && r.postDataJSON().events.some((e: { liked: boolean }) => e.liked));
  await (await onScreen(page)).card.getByRole("button", { name: "Like" }).click();
  const body = (await sent).postDataJSON();
  expect(body.shown).toHaveLength(1); // only the clip on screen is kept; everything after it is up for grabs
  await expect(page.getByRole("region", { name: "Your feed" })).toContainText("Liked");
});

test("hiding a topic clears it from everything lined up, and the feed is refilled", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const topic = await hideTopicOnScreen(page);
  const next = await upcoming(page);
  expect(next.length).toBeGreaterThanOrEqual(5);
  expect(next).not.toContain(`Topic: ${topic}`);
});

test("the profile stays on this device: it survives a reload, and another visitor doesn't get it", async ({ page, browser }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const topic = await hideTopicOnScreen(page);
  await page.reload();
  await expectClipPlaying(page);
  expect((await onScreen(page)).topic).not.toBe(topic);

  const other = await browser.newPage(); // a separate visitor, same persona
  await other.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(other);
  expect((await onScreen(other)).topic).toBe(topic); // George's strongest topic still leads for them
  await other.close();
});

test("Reset clears everything the algorithm knows about you", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const topic = await hideTopicOnScreen(page);
  await page.getByRole("region", { name: "Your feed" }).click();
  await page.getByRole("button", { name: "Reset what it learned" }).click();
  await expect(page.getByRole("dialog", { name: "Your feed" })).not.toContainText(`Hidden: ${topic}`);
  await page.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expectClipPlaying(page);
  expect((await onScreen(page)).topic).toBe(topic);
});

test("a late answer never replaces the clip the viewer has swiped to", async ({ page }) => {
  let held = false;
  await page.route("**/feed", async (route) => {
    const req = route.request();
    const liked = req.method() === "POST" && req.postDataJSON().events.some((e: { liked: boolean }) => e.liked);
    if (!liked || held) return route.continue();
    held = true; // the answer to the like arrives late, and with different clips
    const res = await route.fetch();
    const json = await res.json();
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ response: res, json: { ...json, items: json.items.reverse() } });
  });
  const src = async () => page.locator(`[data-index="${await playingCard(page)}"] video`).getAttribute("src");

  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  await (await onScreen(page)).card.getByRole("button", { name: "Like" }).click();
  await swipeToNext(page);
  const before = await src();
  await page.waitForTimeout(2500);
  expect(held).toBe(true);
  expect(await src()).toBe(before);
});

test("the typical feed offers no way to steer it", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=baseline");
  await expectClipPlaying(page);
  await expect((await onScreen(page)).card.getByRole("button", { name: "Not for me" })).toHaveCount(0);
});
