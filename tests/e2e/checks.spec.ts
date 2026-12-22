import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

test("the sample shows a failing and a passing check", async ({ page }) => {
  await page.goto("/how-it-works");
  await page.getByRole("button", { name: "Try it with a sample" }).click();

  await expect(
    page.getByRole("heading", { name: "3 problems in the response" }),
  ).toBeVisible();
  await expect(page.getByText("customer.email is missing")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Received response" }).getByText("should be integer"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Fixed" }).click();
  await expect(
    page.getByRole("heading", { name: "The response matches" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("cell", { name: "Matches" })).toHaveCount(1);
  await expect(page.getByRole("cell", { name: "3 problems" })).toHaveCount(1);
});

test.describe("with a real API", () => {
  let server: Server;
  let apiUrl: string;

  test.beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url === "/login") {
        let body = "";
        request.on("data", (chunk) => (body += chunk));
        request.on("end", () => {
          const valid =
            request.method === "POST" && body.includes('"password": "e2e-value"');
          response.writeHead(valid ? 200 : 404, {
            "content-type": "application/json",
          });
          response.end(
            valid
              ? '{"data":{"auth_token":"issued-value","user_id":"U1"}}'
              : '{"message":"not found"}',
          );
        });
        return;
      }
      const allowed = request.headers.authorization === "Bearer e2e-value";
      response.writeHead(allowed ? 200 : 401, {
        "content-type": "application/json",
      });
      response.end(
        JSON.stringify(
          allowed
            ? { id: 7, name: "Mira", balance: 12.5, nickname: null }
            : { error: "unauthorized" },
        ),
      );
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/users/7`;
  });

  test.afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  test("a check can be created, corrected and deleted", async ({ page }) => {
    await page.goto("/checks/new");
    await page.getByLabel("Name", { exact: true }).fill("User profile");
    await page
      .getByLabel("Expected response (JSON)")
      .fill('{"id": 1, "name": "Ada", "balance": 10, "nickname": "A", "bio": "x"}');
    await page.getByLabel("bio is required").uncheck();
    await page.getByLabel("Type of balance").selectOption("number");

    // An address without a scheme is a likely first mistake.
    await page.getByLabel("API address").fill("localhost:8080/users/7");
    await page.getByRole("button", { name: "Save expected response" }).click();
    await expect(page.getByText("starts with http:// or https://")).toBeVisible();

    await page.getByLabel("API address").fill(apiUrl);
    await page.getByRole("button", { name: "Save expected response" }).click();
    await page.getByRole("button", { name: "Call and compare" }).click();
    await expect(
      page.getByRole("heading", { name: "The API answered with status 401" }),
    ).toBeVisible();

    // Authorization opens by itself after a refusal.
    await page.getByLabel("Type", { exact: true }).selectOption("bearer");
    await page.getByLabel("Token").fill("e2e-value");
    await page.getByRole("button", { name: "Call and compare" }).click();
    await expect(
      page.getByRole("heading", { name: "1 problem in the response" }),
    ).toBeVisible();
    await expect(page.getByText("nickname is null")).toBeVisible();
    await expect(page.getByText("e2e-value")).toHaveCount(0);

    await page.getByText("Details", { exact: true }).click();
    await page.getByRole("link", { name: "Open this result on its own page" }).click();
    await expect(page).toHaveURL(/\/runs\//);
    const failedRun = page.url();
    await page.goBack();

    // The token is still there after an edit.
    await page.getByRole("link", { name: "change what you expect" }).click();
    await expect(page.getByLabel("bio is required")).not.toBeChecked();
    await page.getByLabel("nickname can be null").check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("The API was not called")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "The response matches" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Call and compare" }).click();
    await expect(page.getByText("The API was not called")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "The response matches" }),
    ).toBeVisible();

    await page.goto(failedRun);
    await expect(
      page.getByText("You changed the expected response after this comparison."),
    ).toBeVisible();

    await page.getByRole("link", { name: "Open the check" }).click();
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Yes, delete" }).click();
    await expect(page.getByRole("link", { name: "User profile" })).toHaveCount(0);

    await page.goto(failedRun);
    await expect(page.getByRole("heading", { name: "Nothing here" })).toBeVisible();
  });

  test("a login request copied as cURL can be sent, saved and run", async ({
    browser,
    page,
  }) => {
    const loginUrl = apiUrl.replace("/users/7", "/login");
    await page.goto("/checks/new");
    await page.getByLabel("API address").fill(loginUrl);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("such as POST for a login")).toBeVisible();

    await page.getByRole("button", { name: "Import cURL" }).click();
    await page.getByLabel("cURL command").fill(
      `curl '${loginUrl}' \\
  -H 'accept: application/json' \\
  -H 'content-type: application/json' \\
  --data-raw '{"user_id":"U1","password":"e2e-value"}'`,
    );
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByLabel("Method")).toHaveValue("POST");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByLabel("Type of data.auth_token")).toHaveValue("string");

    // Expecting another type changes the example too, so both can be saved.
    await page.getByLabel("Type of data.user_id").selectOption("integer");
    await expect(page.getByText("API returned string")).toBeVisible();
    await page.getByRole("button", { name: "Save expected response" }).click();
    await page.getByRole("button", { name: "Call and compare" }).click();
    await expect(page.getByText("data.user_id is a string")).toBeVisible();
    await expect(page.getByText("issued-value")).toHaveCount(0);

    await page.getByRole("button", { name: "Paste a response" }).click();
    await page
      .getByLabel("Response to compare (JSON)")
      .fill('{"data":{"auth_token":"x","user_id":5}}');
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "The response matches" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Call the API" }).click();

    // This tab still has the password after a reload. A new one asks for it.
    await page.reload();
    await page.getByRole("button", { name: "Call the API" }).click();
    await page.getByRole("button", { name: "Call and compare" }).click();
    await expect(page.getByText("data.user_id is a string")).toBeVisible();

    const other = await browser.newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: "Call and compare" }).click();
    await expect(other.getByText("The body has no value for password")).toBeVisible();
    await other.close();
  });
});

test("nothing is wider than a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/how-it-works");
  await page.getByRole("button", { name: "Try it with a sample" }).click();
  await expect(
    page.getByRole("heading", { name: "3 problems in the response" }),
  ).toBeVisible();

  for (const path of [page.url(), `${page.url()}?tab=expected`, "/", "/checks/new"]) {
    await page.goto(path);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
      path,
    ).toBeLessThanOrEqual(0);
  }
});

test("other websites and host names are refused", async ({ request }) => {
  const check = { name: "From elsewhere", expectedJsonText: "{}" };
  const crossSite = await request.post("/api/checks", {
    data: check,
    headers: { origin: "https://evil.example" },
  });
  const plainText = await request.post("/api/checks", {
    data: JSON.stringify(check),
    headers: { "content-type": "text/plain" },
  });
  const rebound = await request.get("/", { headers: { host: "evil.example" } });

  expect(crossSite.status()).toBe(403);
  expect(plainText.status()).toBe(415);
  expect(rebound.status()).toBe(403);
});
