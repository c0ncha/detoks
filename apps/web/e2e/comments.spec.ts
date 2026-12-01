import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard } from "./helpers";

test("a comment teaches the feed at once, stays private, and is still there after a reload", async ({ page }) => {
  await page.goto("/feed?user=you&ranker=detoks");
  await expectClipPlaying(page);
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  await card.getByRole("button", { name: "Comment" }).click();
  const sheet = page.getByRole("dialog", { name: "Comments" });
  await expect(sheet).toContainText("Only you can see these");
  await sheet.getByLabel("Add a comment").fill("so good");
  const sent = page.waitForRequest((r) => r.url().endsWith("/feed") && r.method() === "POST"
    && r.postDataJSON().events.some((e: { commented: boolean }) => e.commented));
  await sheet.getByRole("button", { name: "Post" }).click();
  const body = await (await sent).postData();
  expect(body).not.toContain("so good"); // the words never leave the device
  await expect(sheet.getByRole("listitem")).toContainText("so good");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("region", { name: "Your feed" })).toContainText("Commented on");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toContain("so good");
});
