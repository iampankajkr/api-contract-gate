import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

test("the order example fails, then passes, and both reports are kept", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Try the order example" }).click();
  await page.getByRole("button", { name: "Review fields" }).click();
  await expect(page.getByRole("heading", { name: "Check the rules" })).toBeVisible();
  await page.getByRole("button", { name: "Save contract" }).click();

  await page.getByRole("button", { name: "Run broken sample" }).click();
  await expect(
    page.getByRole("heading", { name: "The API does not match the contract" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "3 problems to fix" })).toBeVisible();
  await expect(
    page.getByRole("row", { name: "/customer/email Missing" }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: "/items/0/quantity Wrong type integer string" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Check again" }).click();
  await page.getByRole("button", { name: "Run corrected sample" }).click();
  await expect(
    page.getByRole("heading", { name: "The API matches the contract" }),
  ).toBeVisible();

  const reportUrl = page.url();
  await page.reload();
  await expect(page).toHaveURL(reportUrl);
  await expect(page.getByText("Passed")).toBeVisible();

  await page.goBack();
  const reports = page.getByRole("region", { name: "Reports" });
  await expect(reports.getByRole("listitem")).toHaveCount(2);
  await expect(reports.getByRole("listitem").first()).toContainText("Passed");
});

test.describe("with a real API", () => {
  let server: Server;
  let apiUrl: string;
  let user: Record<string, unknown>;

  test.beforeAll(async () => {
    server = createServer((request, response) => {
      const allowed = request.headers.authorization === "Bearer e2e-value";
      response.writeHead(allowed ? 200 : 401, {
        "content-type": "application/json",
      });
      response.end(JSON.stringify(allowed ? user : { error: "unauthorized" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/users/7`;
  });

  test.afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  test("a contract can be checked, revised and deleted", async ({ page }) => {
    user = { id: 7, name: "Mira", balance: 12.5, nickname: null };

    await page.goto("/contracts/new");
    await page.getByLabel("Contract name").fill("User profile");
    await page
      .getByLabel("Example response")
      .fill('{"id": 1, "name": "Ada", "balance": 10, "nickname": "A", "bio": "x"}');
    await page.getByRole("button", { name: "Review fields" }).click();
    await page.getByLabel("bio is required").uncheck();
    await page.getByLabel("Type of balance").selectOption("number");
    await page.getByRole("button", { name: "Save contract" }).click();
    await expect(page.getByText("Optional: bio.")).toBeVisible();
    await expect(page.getByText("Run broken sample")).toHaveCount(0);

    // A URL without a scheme is a likely first mistake.
    await page.getByLabel("URL", { exact: true }).fill("localhost:8080/users/7");
    await page.getByRole("button", { name: "Run check" }).click();
    await expect(page.getByText("starts with http:// or https://")).toBeVisible();

    await page.getByLabel("URL", { exact: true }).fill(apiUrl);
    await page.getByRole("button", { name: "Run check" }).click();
    await expect(page.getByText("The API refused access.")).toBeVisible();

    await page.getByRole("link", { name: "Check again" }).click();
    await expect(page.getByLabel("URL", { exact: true })).toHaveValue(apiUrl);
    await page.getByText("Request headers", { exact: true }).click();
    await page.getByLabel("One header per line").fill("Authorization: Bearer e2e-value");
    await page.getByRole("button", { name: "Run check" }).click();
    await expect(page.getByRole("heading", { name: "1 problem to fix" })).toBeVisible();
    await expect(page.getByRole("row", { name: "/nickname Wrong type string null" })).toBeVisible();
    await expect(page.getByText("e2e-value")).toHaveCount(0);
    const failedReport = page.url();

    await page.getByRole("link", { name: "← User profile" }).click();
    await page.getByRole("link", { name: "Change contract" }).click();
    await expect(page.getByLabel("bio is required")).not.toBeChecked();
    await page.getByLabel("nickname can be null").check();
    await page.getByRole("button", { name: "Save revision 2" }).click();
    await expect(page.getByText("Revision 2", { exact: true })).toBeVisible();

    await page.getByText("Request headers", { exact: true }).click();
    await page.getByLabel("One header per line").fill("Authorization: Bearer e2e-value");
    await page.getByRole("button", { name: "Run check" }).click();
    await expect(
      page.getByRole("heading", { name: "The API matches the contract" }),
    ).toBeVisible();

    await page.goto(failedReport);
    await expect(
      page.getByText("The contract has changed since this check."),
    ).toBeVisible();

    await page.getByRole("link", { name: "← User profile" }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete contract" }).click();
    await expect(page.getByRole("heading", { name: "Contracts" })).toBeVisible();
    await expect(page.getByText("User profile")).toHaveCount(0);

    await page.goto(failedReport);
    await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  });
});

test("other websites and host names are refused", async ({ request }) => {
  const contract = { name: "From elsewhere", expectedJsonText: "{}" };
  const crossSite = await request.post("/api/contracts", {
    data: contract,
    headers: { origin: "https://evil.example" },
  });
  const plainText = await request.post("/api/contracts", {
    data: JSON.stringify(contract),
    headers: { "content-type": "text/plain" },
  });
  const rebound = await request.get("/", { headers: { host: "evil.example" } });

  expect(crossSite.status()).toBe(403);
  expect(plainText.status()).toBe(415);
  expect(rebound.status()).toBe(403);
});
