import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function onScreen(page: Page) {
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  const topic = (await card.getByLabel(/^Topic: /).getAttribute("aria-label"))!.replace("Topic: ", "");
  return { card, topic };
}

test("'No videos like this' removes that topic from the rest of the feed", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const { card, topic } = await onScreen(page);

  await card.getByRole("button", { name: "Not for me" }).click();
  await page.getByRole("dialog", { name: "Not for me" }).getByRole("button", { name: /No videos like this/ }).click();
  await expect(page.getByRole("status")).toContainText(`You won't see ${topic} videos.`);
  await page.getByRole("button", { name: "Done" }).click();

  for (let i = 0; i < 4; i++) {
    await swipeToNext(page);
    expect((await onScreen(page)).topic).not.toBe(topic);
  }
});

test("'Show less of this' confirms what changed and can be undone", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const { card, topic } = await onScreen(page);

  await card.getByRole("button", { name: "Not for me" }).click();
  const sheet = page.getByRole("dialog", { name: "Not for me" });
  await sheet.getByRole("button", { name: /Show less of this/ }).click();
  await expect(sheet.getByRole("status")).toContainText(`You'll see less ${topic}.`);

  await sheet.getByRole("button", { name: "Undo" }).click();
  await expect(sheet.getByRole("status")).toContainText(`Back to normal for ${topic}.`);
});
