import { expect, test } from "@playwright/test";

test("login follows invitation and reset links and clears the fragment on exit", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && /hydrat|react error/i.test(msg.text())) errors.push(msg.text());
  });
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/login#invite-example");
  await expect(page.getByRole("heading", { name: "Join your household" })).toBeVisible();
  await expect(page.getByLabel("Invited email")).toBeVisible();
  await page.goto("/login#reset=example");
  await expect(page.getByRole("heading", { name: "Choose a password" })).toBeVisible();
  await expect(page.getByLabel("New password")).toHaveAttribute("autocomplete", "new-password");
  await page.getByRole("button", { name: "Set or reset password" }).tap();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Email me a link" })).toBeVisible();
  await page.getByRole("button", { name: "Back to sign in" }).tap();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "autocomplete",
    "current-password",
  );
  expect(errors).toEqual([]);
});
