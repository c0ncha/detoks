import { expect, test } from "@playwright/test";
import { expectClipPlaying, playingCard } from "./helpers";

test("each clip shows its topic, and Why this explains the pick in a sentence", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);

  const chip = card.getByLabel(/^Topic: /);
  await expect(chip).toBeVisible();
  const topic = (await chip.getAttribute("aria-label"))!.replace("Topic: ", "");

  await card.getByRole("button", { name: "Why this" }).click();
  const sheet = page.getByRole("dialog", { name: "Why this video" });
  await expect(sheet).toContainText(new RegExp(`${topic} is one of your interests\\.|widen your mix: ${topic}\\.`));
});

test("Baseline's Why this admits it is predicting watch time", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=baseline");
  await expectClipPlaying(page);
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  await card.getByRole("button", { name: "Why this" }).click();
  await expect(page.getByRole("dialog", { name: "Why this video" })).toContainText("likely to watch it for about");
});

test("Why this lists only the factors that moved the score, and says how many had no effect", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  await card.getByRole("button", { name: "Why this" }).click();
  const sheet = page.getByRole("dialog", { name: "Why this video" });

  // A fresh session: nothing flagged, no autopilot streak yet, so those two factors contribute 0.
  await expect(sheet).toContainText("2 other factors had no effect");
  await expect(sheet).not.toContainText("Sensitive-content penalty");
});
