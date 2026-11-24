import { expect, test } from "@playwright/test";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function topicOnScreen(page: import("@playwright/test").Page) {
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  return { card, topic: (await card.getByLabel(/^Topic: /).getAttribute("aria-label"))!.replace("Topic: ", "") };
}

test("the 'Your feed' strip shows what the ranker believes and reports each change", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const strip = page.getByRole("region", { name: "Your feed" });
  const { card, topic } = await topicOnScreen(page);
  await expect(strip).toContainText(topic); // George's strongest topic leads

  await card.locator("video").dblclick();
  await swipeToNext(page); // the like is sent when the viewer moves on
  await expect(strip).toContainText(`Liked ${topic} →`);
});

test("tapping the strip opens the full picture, including reset", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const { card, topic } = await topicOnScreen(page);

  await card.getByRole("button", { name: "Not for me" }).click();
  await page.getByRole("dialog", { name: "Not for me" }).getByRole("button", { name: "No videos like this" }).click();
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByRole("region", { name: "Your feed" }).click();
  const panel = page.getByRole("dialog", { name: "Your feed" });
  await expect(panel).toContainText(`No more ${topic}`);
  await expect(panel.getByRole("listitem").first()).toContainText("%");
  await expect(panel.getByRole("button", { name: "Reset what it learned" })).toBeVisible();
});
