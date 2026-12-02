import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

test("a flagged clip's Why this says Detoks keeps these to a few, however much you watch them", async ({ page }) => {
  await page.goto("/feed?user=you&ranker=detoks");
  await expectClipPlaying(page);
  // Turn Looks (where the fixture's one flagged clip lives) all the way up, so the clip comes soon.
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  const editor = page.getByRole("dialog", { name: "Your algorithm" });
  await editor.getByRole("button", { name: /^Looks:/ }).click({ force: true });
  for (let i = 0; i < 6; i++) await editor.getByRole("button", { name: "More Looks" }).click();
  await editor.getByRole("button", { name: "Done" }).click();

  let card = page.locator(`[data-index="${await playingCard(page)}"]`);
  for (let i = 0; i < 15 && !(await card.getByText(/^Sensitive:/).isVisible()); i++) {
    await swipeToNext(page);
    card = page.locator(`[data-index="${await playingCard(page)}"]`);
  }
  await expect(card.getByText(/^Sensitive:/)).toBeVisible();
  await card.getByRole("button", { name: "Why this" }).click();
  const limit = page.getByRole("dialog", { name: "Why this video" }).getByLabel("Harm limit");
  await expect(limit).toContainText("Labeled body image. Detoks keeps these to 1 in 10 clips, however much you watch them.");
});
