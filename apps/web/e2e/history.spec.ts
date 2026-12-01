import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, swipeToNext } from "./helpers";

const src = (page: Page) => page.evaluate(() => [...document.querySelectorAll("video")].find((v) => !v.paused)!.src.split("/").pop()!);

test("history is on: across visits no clip repeats, and the editor says how many you've seen", async ({ page }) => {
  const seen: string[] = [];
  for (let visit = 0; visit < 3; visit++) {
    await page.goto("/");
    await page.goto("/feed?user=you&ranker=detoks");
    for (let i = 0; i < 3; i++) {
      await expectClipPlaying(page);
      seen.push(await src(page));
      if (i < 2) await swipeToNext(page);
    }
  }
  expect(new Set(seen).size).toBe(9);
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  await expect(page.getByRole("dialog", { name: "Your algorithm" })).toContainText(/You.ve seen (9|10) of 24 clips/);
});
