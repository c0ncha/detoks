import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function onScreen(page: Page) {
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  const topic = (await card.getByLabel(/^Topic: /).getAttribute("aria-label"))!.replace("Topic: ", "");
  const title = await card.getByText(/ clip \d+$/).innerText(); // fixture titles are "<Topic> clip <n>"
  return { card, topic, title };
}

async function openBehindTheScenes(page: Page) {
  const toggle = page.getByRole("button", { name: "Behind the scenes" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  return page.getByRole("region", { name: "Behind the scenes" });
}

test.describe("on a laptop", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("Behind the scenes sits beside the phone and shows how the clip on screen was picked", async ({ page }) => {
    await page.goto("/feed?user=george&ranker=detoks");
    await expectClipPlaying(page);
    const panel = await openBehindTheScenes(page);

    const phone = await page.locator("[data-index]").first().boundingBox();
    const side = await panel.boundingBox();
    expect(side!.x).toBeGreaterThanOrEqual(phone!.x + phone!.width); // next to the phone, not over it

    await expect(panel).toContainText(/of \d+ candidates/);
    const shortlist = panel.getByRole("list", { name: "Shortlist" });
    const first = await onScreen(page);
    await expect(shortlist.locator("[aria-current=true]")).toContainText(first.title);

    await swipeToNext(page);
    const second = await onScreen(page);
    await expect(shortlist.locator("[aria-current=true]")).toContainText(second.title);
  });
});

test("on a phone, 'If it picked now' drops a topic the moment you hide it", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const { card, topic } = await onScreen(page);

  let panel = await openBehindTheScenes(page);
  const upNext = panel.getByRole("list", { name: "If it picked now" });
  await expect(upNext).toContainText(topic);
  await panel.getByRole("button", { name: "Close" }).click();

  await card.getByRole("button", { name: "Not for me" }).click();
  await page.getByRole("dialog", { name: "Not for me" }).getByRole("button", { name: "No videos like this" }).click();
  await page.getByRole("button", { name: "Done" }).click();

  panel = await openBehindTheScenes(page);
  await expect(panel.getByRole("list", { name: "If it picked now" })).not.toContainText(topic);
  await expect(panel).toContainText(/hidden topics?/i);
});
