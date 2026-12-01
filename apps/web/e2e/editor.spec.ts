import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectClipPlaying, playingCard, swipeToNext } from "./helpers";

async function openEditor(page: Page, query = "user=you&ranker=detoks") {
  await page.goto(`/feed?${query}`);
  await expectClipPlaying(page);
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  const editor = page.getByRole("dialog", { name: "Your algorithm" });
  await settled(editor); // clicking a moving bubble makes Playwright scroll the panel
  return editor;
}

const bubble = (editor: ReturnType<Page["getByRole"]>, topic: string) => editor.getByRole("button", { name: new RegExp(`^${topic}:`) });
const wanted = async (editor: ReturnType<Page["getByRole"]>, topic: string) =>
  Number((await bubble(editor, topic).getAttribute("aria-label"))!.match(/(\d+)% wanted/)![1]);
/** Click away from the bubble being edited, which sets its size and lets the others settle around it. */
const clickOff = (editor: ReturnType<Page["getByRole"]>) => editor.getByText("Outline: wanted.").click();
/** Wait until the bubbles have stopped moving. */
async function settled(editor: ReturnType<Page["getByRole"]>) {
  const all = () => editor.getByRole("group", { name: "Topics" }).locator("g[role=button]").evaluateAll((gs) => gs.map((g) => g.getAttribute("transform")!.match(/-?[\d.]+/g)!.map((n) => Math.round(Number(n))).join()).join("|"));
  let last = "", still = 0;
  await expect.poll(async () => { const now = await all(); still = now === last ? still + 1 : 0; last = now; return still; }, { intervals: [200], timeout: 15_000 }).toBeGreaterThanOrEqual(3);
}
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
  await clickOff(editor);
  expect(await wanted(editor, "Gaming")).toBeLessThan(14);
  await expect.poll(() => upNext(editor).getByText("Food", { exact: true }).count()).toBeGreaterThanOrEqual(2);

  await editor.getByRole("button", { name: "Done" }).click();
  const seen = [];
  for (let i = 0; i < 3; i++) { await swipeToNext(page); seen.push(await topicOnScreen(page)); }
  expect(seen).toContain("Food");
});

test("the other bubbles hold still while one is resized, and settle only after you click off it", async ({ page }) => {
  const editor = await openEditor(page);
  await bubble(editor, "Food").click();
  const others = ["Gaming", "Looks", "Comedy", "Animals"];
  const where = () => Promise.all(others.map(async (t) => (await bubble(editor, t).locator("circle").first().boundingBox())!));
  const before = await where();
  const moved = async () => Math.max(...(await where()).map((b, i) => Math.max(Math.abs(b.x - before[i].x), Math.abs(b.y - before[i].y), Math.abs(b.width - before[i].width))));

  const h = (await editor.getByTestId("resize-handle").boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + 30, h.y + h.height / 2 - 30, { steps: 8 });
  expect(await moved()).toBeLessThan(1.5); // mid-drag
  await page.mouse.up();
  await page.waitForTimeout(800);
  expect(await moved()).toBeLessThan(1.5); // let go, but still on Food
  const set = await wanted(editor, "Food");
  expect(set).toBeGreaterThan(25);

  await clickOff(editor);
  await settled(editor);
  expect(await moved()).toBeGreaterThan(5);
  expect(Math.abs((await wanted(editor, "Food")) - set)).toBeLessThanOrEqual(1);
});

test("dragging a bubble around doesn't shove the others", async ({ page }) => {
  const editor = await openEditor(page);
  await settled(editor);
  const from = (await bubble(editor, "Comedy").boundingBox())!, gaming = bubble(editor, "Gaming").locator("circle").first();
  const before = await gaming.boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2, { steps: 8 });
  const after = (await gaming.boundingBox())!;
  expect(Math.hypot(after.x - before!.x, after.y - before!.y)).toBeLessThan(1.5);
  await page.mouse.up();
});

test("dragging a bubble's handle outward grows it", async ({ page }) => {
  const editor = await openEditor(page);
  await bubble(editor, "Animals").click();
  const before = await wanted(editor, "Animals");
  await settled(editor);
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
  await settled(editor);
  const from = (await bubble(editor, "Comedy").boundingBox())!;
  const bin = (await editor.getByTestId("ban-target").boundingBox())!; // just below the bubbles
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(bin.x + bin.width / 2, bin.y + bin.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(bubble(editor, "Comedy")).toHaveCount(0);
  await expect(editor.getByTestId("ban-target")).toContainText("Comedy"); // it stays in sight, in the banned color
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

test("a topic you set stays put when you set another", async ({ page }) => {
  const editor = await openEditor(page);
  for (const t of ["Food", "Gaming"]) {
    await bubble(editor, t).click();
    for (let i = 0; i < 3; i++) await editor.getByRole("button", { name: `More ${t}` }).click();
    await editor.getByRole("button", { name: `Set ${t}` }).click();
    await settled(editor);
    if (t === "Food") await expect.poll(() => wanted(editor, "Food")).toBeGreaterThan(35);
  }
  const food = await wanted(editor, "Food");
  expect(food).toBeGreaterThan(35);
  expect(await wanted(editor, "Looks")).toBeLessThan(10); // the ones you didn't set made room
});

test("a resized bubble never jumps back when you go straight to another one", async ({ page }) => {
  const editor = await openEditor(page);
  await bubble(editor, "Food").click();
  for (let i = 0; i < 3; i++) await editor.getByRole("button", { name: "More Food" }).click();
  const size = async () => (await bubble(editor, "Food").locator("circle").first().boundingBox())!.width;
  const big = await size();
  await bubble(editor, "Looks").dispatchEvent("pointerdown", { pointerId: 1, clientX: 60, clientY: 300 });
  expect(await size()).toBeGreaterThan(big * .97);
});

test("'What I set' keeps the mix exactly where you put it, whatever you like", async ({ page }) => {
  const editor = await openEditor(page);
  await bubble(editor, "Food").click();
  for (let i = 0; i < 2; i++) await editor.getByRole("button", { name: "More Food" }).click();
  await clickOff(editor);
  await editor.getByRole("radio", { name: /^What I set/ }).click();
  await expect(editor.getByRole("radio", { name: /^What I set/ })).toBeChecked();
  await settled(editor);
  const before = await wanted(editor, "Food");
  await editor.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "Your feed" })).toContainText("Only what you set");
  for (let i = 0; i < 2; i++) {
    const card = page.locator(`[data-index="${await playingCard(page)}"]`);
    await card.getByRole("button", { name: "Like" }).click();
    await swipeToNext(page);
  }
  await page.getByRole("button", { name: "Edit your algorithm" }).click();
  expect(await wanted(editor, "Food")).toBe(before);
});

test("watching alone says nothing, and a like does", async ({ page }) => {
  await page.goto("/feed?user=you&ranker=detoks");
  await expectClipPlaying(page, 1.2);
  const strip = page.getByRole("region", { name: "Your feed" });
  await swipeToNext(page);
  await expectClipPlaying(page);
  await expect(strip).not.toContainText(/→/);
  const card = page.locator(`[data-index="${await playingCard(page)}"]`);
  await card.getByRole("button", { name: "Like" }).click();
  await expect(strip).toContainText(/Liked .* → more/);
});

test("a growing bubble stays inside the canvas, wherever it was", async ({ page }) => {
  const editor = await openEditor(page);
  const canvas = (await editor.getByRole("group", { name: "Topics" }).boundingBox())!;
  for (const t of ["Animals", "Comedy"]) {
    await bubble(editor, t).click();
    for (let i = 0; i < 5; i++) await editor.getByRole("button", { name: `More ${t}` }).click();
    const b = (await bubble(editor, t).locator("circle").first().boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(canvas.y - 3);
    expect(b.x).toBeGreaterThanOrEqual(canvas.x - 3);
    expect(b.x + b.width).toBeLessThanOrEqual(canvas.x + canvas.width + 3);
    await editor.getByRole("button", { name: `Less ${t}` }).click();
    await editor.getByRole("button", { name: `Set ${t}` }).click();
    await settled(editor);
  }
});
