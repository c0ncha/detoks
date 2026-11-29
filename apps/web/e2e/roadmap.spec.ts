import { expect, test } from "@playwright/test";

test("the home page has a short checklist of what's still to build", async ({ page }) => {
  await page.goto("/");
  const todo = page.getByRole("region", { name: "Still to build" });
  const items = todo.getByRole("listitem");
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBeLessThanOrEqual(12); // short on purpose
  await expect(todo).toContainText("Dusk recap");
  await expect(todo.getByRole("link", { name: /PLAN\.md/ })).toBeVisible(); // where the full list lives
});
