import { describe, expect, test } from "vitest";

import {
  EMPTY_REQUEST,
  findMissing,
  parseApiRequest,
  requestHeaders,
  withoutSecrets,
  type ApiRequest,
} from "@/core/http/api-request";
import { isSecretName, maskSecrets } from "@/core/http/secrets";

function post(change: Partial<ApiRequest>): ApiRequest {
  return { ...EMPTY_REQUEST, method: "POST", url: "http://localhost/x", ...change };
}

describe("parseApiRequest", () => {
  test("fills_in_what_is_left_out_and_drops_blank_rows", () => {
    expect(
      parseApiRequest({
        url: " http://localhost/x ",
        headers: [
          { name: " X-Device ", value: "web" },
          { name: "", value: " " },
        ],
      }),
    ).toEqual({
      ...EMPTY_REQUEST,
      url: "http://localhost/x",
      headers: [{ name: "X-Device", value: "web" }],
    });
  });

  test.each([
    [null],
    [{ method: "get" }],
    [{ url: 1 }],
    [{ headers: {} }],
    [{ headers: [{ name: "", value: "x" }] }],
    [{ headers: [{ name: "X", value: "a\r\nY: b" }] }],
    [{ auth: { type: "digest" } }],
    [{ auth: { type: "apiKey", name: "", value: "x" } }],
    [{ body: { type: "form", fields: [{ name: "a" }] } }],
    [{ body: { type: "json", text: "{" } }],
  ])("refuses_%j", (input) => {
    expect(() => parseApiRequest(input)).toThrow();
  });
});

describe("requestHeaders", () => {
  test("keeps_a_content_type_that_was_chosen", () => {
    const body = { type: "json", text: "{}" } as const;
    const chosen = [{ name: "content-type", value: "application/vnd.api+json" }];

    expect(requestHeaders(post({ body }))).toEqual({
      "Content-Type": "application/json",
    });
    expect(requestHeaders(post({ body, headers: chosen }))).toEqual({
      "content-type": "application/vnd.api+json",
    });
  });
});

describe("secrets", () => {
  test.each([
    "password", "newPassword", "passwd", "pwd", "client_secret", "auth_token",
    "accessToken", "refresh-token", "jwt", "api_key", "apiKey", "x-session-id",
    "otp", "userOtp", "totp_code", "pin", "login_pin", "mpin", "twofa",
  ])("treats_%s_as_a_secret", (name) => {
    expect(isSecretName(name)).toBe(true);
  });

  test.each([
    "user_id", "email", "tokenType", "instrument_token", "exchangeToken",
    "next_page_token", "pinCode", "shipping", "secretary", "keyboard", "option",
  ])("does_not_treat_%s_as_a_secret", (name) => {
    expect(isSecretName(name)).toBe(false);
  });

  test("masks_values_in_JSON_text_and_keeps_everything_else", () => {
    expect(
      maskSecrets(
        '{ "id": 12345678901234567890, "token":"a\\"b", "otp": 1234,\n "password": null, "note": "token" }',
      ),
    ).toBe(
      '{ "id": 12345678901234567890, "token":"<not saved>", "otp": 0,\n "password": null, "note": "token" }',
    );
  });

  test("masks_a_value_that_was_cut_short", () => {
    expect(maskSecrets('{"id":1,"token":"abcdef')).toBe(
      '{"id":1,"token":"<not saved>"',
    );
  });

  test("removes_every_secret_of_a_request_and_asks_for_it_again", () => {
    const cases: [Partial<ApiRequest>, string][] = [
      [{ auth: { type: "bearer", token: "hidden" } }, "auth"],
      [{ auth: { type: "basic", username: "asha", password: "hidden" } }, "auth"],
      [{ auth: { type: "basic", username: "hidden", password: "" } }, "auth"],
      [{ auth: { type: "apiKey", name: "X-Key", value: "hidden" } }, "auth"],
      [{ headers: [{ name: "X-Auth-Token", value: "hidden" }] }, "headers"],
      [{ body: { type: "json", text: '{"password":"hidden"}' } }, "body"],
      [{ body: { type: "json", text: '{"otp":987654}' } }, "body"],
      [
        { body: { type: "form", fields: [{ name: "pwd", value: "hidden" }] } },
        "body",
      ],
    ];

    for (const [change, part] of cases) {
      const saved = withoutSecrets(post(change));
      expect(findMissing(post(change)), part).toBeNull();
      expect(JSON.stringify(saved)).not.toMatch(/hidden|987654/);
      expect(findMissing(saved)?.part).toBe(part);
      expect(withoutSecrets(saved)).toEqual(saved);
    }
  });
});
