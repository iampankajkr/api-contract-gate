import { expect, test } from "@playwright/test";

test("creates a contract and proves the broken-to-passing workflow", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Create a contract" }).click();

  await page.getByRole("button", { name: "Preview Contract" }).click();
  await expect(
    page.getByRole("heading", { name: "Schema preview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save Revision 1" }).click();

  await expect(
    page.getByRole("heading", { name: "Validate an endpoint" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Broken sample" }).click();
  await page.getByRole("button", { name: "Run Validation" }).click();

  await expect(page.getByRole("heading", { name: "Gate not cleared." })).toBeVisible();
  await expect(page.getByText("/customer/email")).toBeVisible();
  await expect(page.getByText("/total", { exact: true })).toBeVisible();
  await expect(page.getByText("/items/0/quantity")).toBeVisible();
  await expect(page.getByText("Expected number · received string")).toBeVisible();

  await page.getByRole("link", { name: "Back to contract" }).click();
  await page.getByRole("button", { name: "Corrected sample" }).click();
  await page.getByRole("button", { name: "Run Validation" }).click();

  await expect(page.getByText("Passed")).toBeVisible();
  const stableReportUrl = page.url();
  expect(stableReportUrl).toContain("/runs/");

  await page.reload();
  await expect(page).toHaveURL(stableReportUrl);
  await expect(page.getByText("Passed")).toBeVisible();
  await expect(page.getByText("Current approved revision")).toBeVisible();
});
