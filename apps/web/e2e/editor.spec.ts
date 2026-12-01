import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function openEditor(page: Page, query = "user=you&ranker=detoks") {
  await page.goto(`/feed?${query}`);
  await expectClipPlaying(page);
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  return page.getByRole("dialog", { name: "Your algorithm" });
}

const bubble = (editor: ReturnType<Page["getByRole"]>, topic: string) => editor.getByRole("button", { name: new RegExp(`^${topic}:`) });
const wanted = async (editor: ReturnType<Page["getByRole"]>, topic: string) =>
  Number((await bubble(editor, topic).getAttribute("aria-label"))!.match(/(\d+)% wanted/)![1]);
const upNext = (editor: ReturnType<Page["getByRole"]>) => editor.getByRole("list", { name: "Up next" });

async function topicOnScreen(page: Page) {
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  return (await card.getByLabel(/^Topic: /).getAttribute("aria-label"))!.replace("Topic: ", "");
}

test("every topic has a bubble, and on a fresh profile they're about equal", async ({ page }) => {
  const editor = await openEditor(page);
  for (const t of ["Gaming", "Looks", "Comedy", "Animals", "Food", "Sports & fitness"]) {
    expect(Math.abs(await wanted(editor, t) - 17)).toBeLessThanOrEqual(3);
  }
});

test("More grows a topic, shrinks the others, and changes what's up next and the next swipe", async ({ page }) => {
  const editor = await openEditor(page);
  await bubble(editor, "Food").click();
  for (let i = 0; i < 4; i++) await editor.getByRole("button", { name: "More Food" }).click();
  await expect.poll(() => wanted(editor, "Food")).toBeGreaterThan(45);
  expect(await wanted(editor, "Gaming")).toBeLessThan(14);
  await expect.poll(() => upNext(editor).getByText("Food", { exact: true }).count()).toBeGreaterThanOrEqual(2);

  await editor.getByRole("button", { name: "Done" }).click();
  const seen = [];
  for (let i = 0; i < 3; i++) { await swipeToNext(page); seen.push(await topicOnScreen(page)); }
  expect(seen).toContain("Food");
});

test("dragging a bubble's handle outward grows it", async ({ page }) => {
  const editor = await openEditor(page);
  await bubble(editor, "Animals").click();
  const before = await wanted(editor, "Animals");
  await page.waitForTimeout(1200); // let the bubbles settle
  const handle = (await editor.getByTestId("resize-handle").boundingBox())!;
  const b = (await bubble(editor, "Animals").locator("circle").first().boundingBox())!;
  const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  const dx = x - (b.x + b.width / 2), dy = y - (b.y + b.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx * .5, y + dy * .5, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => wanted(editor, "Animals")).toBeGreaterThan(before + 10);
});

test("dropping a bubble on the ban target removes the topic, and it can be allowed again", async ({ page }) => {
  const editor = await openEditor(page);
  await page.waitForTimeout(1200);
  const from = (await bubble(editor, "Comedy").boundingBox())!;
  const bin = (await editor.getByTestId("ban-target").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(bin.x + bin.width / 2, bin.y + bin.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(bubble(editor, "Comedy")).toHaveCount(0);
  await expect(upNext(editor)).not.toContainText("Comedy");

  await editor.getByRole("button", { name: "Allow Comedy again" }).click();
  await expect(bubble(editor, "Comedy")).toBeVisible();
});

test("bubbles work from the keyboard", async ({ page }) => {
  const editor = await openEditor(page);
  const before = await wanted(editor, "Looks");
  await bubble(editor, "Looks").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await expect.poll(() => wanted(editor, "Looks")).toBeGreaterThan(before + 8);
});

test("a word rule counts what it hides as you type, and then hides it", async ({ page }) => {
  const editor = await openEditor(page);
  await editor.getByLabel("Keep out words or phrases").fill("gaming");
  await expect(editor.getByRole("status")).toContainText("hides 4 clips");
  await editor.getByRole("button", { name: "Add rule" }).click();
  await expect(upNext(editor)).not.toContainText("Gaming");
  await editor.getByRole("button", { name: "Remove rule gaming" }).click();
  await expect(editor.getByRole("button", { name: "Remove rule gaming" })).toHaveCount(0);
});

test("the variety slider changes what's up next", async ({ page }) => {
  const editor = await openEditor(page, "user=bob&ranker=detoks");
  const before = await upNext(editor).innerText();
  await editor.getByRole("slider", { name: "Variety" }).fill("0");
  await expect.poll(() => upNext(editor).innerText()).not.toBe(before);
});

test("edits survive a reload, and Reset undoes them", async ({ page }) => {
  let editor = await openEditor(page);
  await bubble(editor, "Food").click();
  for (let i = 0; i < 3; i++) await editor.getByRole("button", { name: "More Food" }).click();
  await expect.poll(() => wanted(editor, "Food")).toBeGreaterThan(35);
  await page.reload();
  await expectClipPlaying(page);
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  editor = page.getByRole("dialog", { name: "Your algorithm" });
  expect(await wanted(editor, "Food")).toBeGreaterThan(35);
  await editor.getByRole("button", { name: "Reset" }).click();
  await expect.poll(() => wanted(editor, "Food")).toBeLessThan(22);
});

test("the typical feed's pencil is locked, and says why", async ({ page }) => {
  await page.goto("/feed?user=you&ranker=baseline");
  await expectClipPlaying(page);
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  await expect(page.getByRole("dialog", { name: "Your algorithm" })).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(/You can.t edit this one/);
});
