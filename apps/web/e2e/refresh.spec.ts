import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying } from "./helpers";

/** Caption of the clip that's playing, or "" if none is (e.g. while a new feed loads). Never waits. */
async function titleOnScreen(page: Page): Promise<string> {
  return page.evaluate(() => {
    const v = [...document.querySelectorAll("video")].find((el) => !el.paused);
    const text = (v?.closest<HTMLElement>("[data-index]")?.innerText ?? "").split("\n");
    return text.find((line) => / clip \d+$/.test(line)) ?? "";
  });
}

test("Refresh starts a new feed of clips the viewer hasn't seen", async ({ page }) => {
  await page.goto("/feed?user=bob&ranker=baseline");
  await expectClipPlaying(page);
  const before = await titleOnScreen(page);

  await page.getByRole("button", { name: "Refresh" }).click();
  await expect.poll(() => titleOnScreen(page), { timeout: 15_000 }).toMatch(/ clip \d+$/);
  expect(await titleOnScreen(page)).not.toBe(before);
});

test("opening the same feed again doesn't replay the clips from last time", async ({ page }) => {
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  const first = await titleOnScreen(page);
  expect(first).toMatch(/ clip \d+$/);

  await page.goto("/");
  await page.goto("/feed?user=george&ranker=detoks");
  await expectClipPlaying(page);
  expect(await titleOnScreen(page)).not.toBe(first);
});
