import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function watchSet(page: Page, n = 3, size = 3) {
  await page.goto(`/feed?user=george&ranker=detoks&size=${size}`);
  for (let i = 0; i < n; i++) {
    await expectClipPlaying(page, 1.2);
    await swipeToNext(page);
  }
  return page.getByRole("region", { name: "Set 1 done" });
}

test("a set ends with what it was and how long it took", async ({ page }) => {
  const card = await watchSet(page);
  await expect(card).toContainText(/3 clips in \d+ s/);
  await expect(card).toContainText(/best match for you out of 24/);
  await expect(card).toContainText(/next 3/i);
});

test("it asks how you feel, then what you remember, then offers something different", async ({ page }) => {
  const card = await watchSet(page);
  await card.getByRole("button", { name: "Tired" }).click();
  await expect(card).toContainText("good place to stop");
  await card.getByRole("button", { name: "Next question" }).click();
  await expect(card).toContainText("Which of these did you just watch?");
  await card.getByRole("group", { name: "Which of these did you just watch?" }).getByRole("button").first().click();
  await expect(card.getByRole("status")).toContainText(/You watched/);
  await card.getByRole("button", { name: "Next question" }).click();
  await expect(card).toContainText(/Seen enough/);
});

test("trying another topic brings it into the next set", async ({ page }) => {
  const card = await watchSet(page);
  for (let i = 0; i < 2; i++) await card.getByRole("button", { name: "Skip question" }).click();
  const offer = card.getByRole("button", { name: /^Try / });
  const topic = (await offer.innerText()).replace("Try ", "").replace(" for a bit", "");
  await offer.click();
  await card.getByRole("button", { name: "Next 3" }).click();
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    await expectClipPlaying(page);
    const at = page.locator(`[data-index="${await playingCard(page)}"]`);
    seen.push((await at.getByLabel(/^Topic: /).getAttribute("aria-label"))!);
    if (i < 2) await swipeToNext(page);
  }
  expect(seen.join()).toContain(topic);
});

test("the next set starts only when asked, and counts from 1 again", async ({ page }) => {
  const card = await watchSet(page);
  await card.getByRole("button", { name: "Next 3" }).click();
  await expectClipPlaying(page);
  const progress = page.getByRole("progressbar", { name: "Today's feed" });
  await expect(progress).toHaveAttribute("aria-valuetext", "1 of 3");
  await expect(page.getByText("Set 2")).toBeVisible();
});

test("taking a break is the main button and ends the feed", async ({ page }) => {
  const card = await watchSet(page);
  await card.getByRole("button", { name: "Take a break" }).click();
  await expect(page.getByText("See you later.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next 3" })).toHaveCount(0);
  await page.getByRole("link", { name: "Choose another algorithm" }).click();
  await expect(page.getByRole("heading", { name: "Choose your algorithm" })).toBeVisible();
});
