import { describe, expect, test } from "vitest";

import { EMPTY_REQUEST } from "@/core/http/api-request";
import { isCurl, parseCurl } from "@/core/http/parse-curl";

const URL = "https://api.example.com/login";
const read = (command: string) => parseCurl(command).request;

describe("parseCurl", () => {
  test("reads_a_command_copied_from_Chrome", () => {
    const { request, notes } = parseCurl(`curl '${URL}' \\
  -H 'accept: application/json, text/plain, */*' \\
  -H 'authorization: Bearer abc.def' \\
  -H 'content-type: application/json' \\
  -b 'sid=1; theme=dark' \\
  -H 'sec-ch-ua: "Chromium";v="140"' \\
  -H 'x-device: web' \\
  --data-raw $'{"name":"O\\'Neil","note":"caf\\u00e9"}' \\
  --compressed`);

    expect(request).toEqual({
      method: "POST",
      url: URL,
      headers: [
        { name: "accept", value: "application/json, text/plain, */*" },
        { name: "Cookie", value: "sid=1; theme=dark" },
        { name: "x-device", value: "web" },
      ],
      auth: { type: "bearer", token: "abc.def" },
      body: { type: "json", text: '{\n  "name": "O\'Neil",\n  "note": "café"\n}' },
    });
    expect(notes).toEqual([]);
  });

  test("reads_a_command_copied_from_Postman", () => {
    expect(
      read(`curl --location --request PUT '${URL}' \\
--header 'Content-Type: application/json' \\
--data-raw '{
    "id": 12345678901234567890
}'`),
    ).toEqual({
      ...EMPTY_REQUEST,
      method: "PUT",
      url: URL,
      body: { type: "json", text: '{\n    "id": 12345678901234567890\n}' },
    });
  });

  test("reads_a_command_for_the_Windows_command_prompt", () => {
    expect(
      read(
        `curl ^"${URL}?a=1^&b=2^" ^\r\n  -H ^"content-type: application/json^" ^\r\n  --data-raw ^"^{^\\^"id^\\^":1^}^"`,
      ),
    ).toMatchObject({
      method: "POST",
      url: `${URL}?a=1&b=2`,
      body: { type: "json", text: '{\n  "id": 1\n}' },
    });
  });

  test("reads_forms_and_logins", () => {
    expect(read(`curl ${URL} -d user=asha -d 'city=New+Delhi'`).body).toEqual({
      type: "form",
      fields: [
        { name: "user", value: "asha" },
        { name: "city", value: "New Delhi" },
      ],
    });
    expect(read(`curl ${URL} -F user=asha -F 'note="a \\"b\\""'`)).toMatchObject({
      method: "POST",
      body: {
        type: "multipart",
        fields: [
          { name: "user", value: "asha" },
          { name: "note", value: 'a "b"' },
        ],
      },
    });
    const basic = { type: "basic", username: "asha", password: "p:1" };
    expect(read(`curl -u asha:p:1 ${URL}`).auth).toEqual(basic);
    expect(read(`curl https://asha:p%3A1@api.example.com/`)).toMatchObject({
      url: "https://api.example.com/",
      auth: basic,
    });
    expect(read(`curl ${URL} -H 'Authorization: Basic ${btoa("asha:p:1")}'`)).toMatchObject(
      { auth: basic, headers: [] },
    );
    // Only the common schemes have fields of their own.
    expect(read(`curl ${URL} -H 'Authorization: token abc'`)).toMatchObject({
      auth: { type: "none" },
      headers: [{ name: "Authorization", value: "token abc" }],
    });
  });

  test("reads_joined_options_and_ignores_the_rest_of_the_line", () => {
    expect(read(`$ curl -sSLXPATCH -o out.json localhost:8080/x | jq .`)).toEqual({
      ...EMPTY_REQUEST,
      method: "PATCH",
      url: "http://localhost:8080/x",
    });
  });

  test("moves_data_to_the_address_with_get", () => {
    expect(
      read(`curl -G '${URL}?a=1' --data-urlencode 'q=x y&z' -d b=2`),
    ).toMatchObject({
      method: "GET",
      url: `${URL}?a=1&q=x%20y%26z&b=2`,
      body: { type: "none" },
    });
  });

  test("tells_what_it_left_out", () => {
    const { notes } = parseCurl(
      `curl -k ${URL} -F file=@a.png -F id=1 -H 'X-Tenant: {{tenant}}'`,
    );

    expect(notes.join(" ")).toMatch(/file for file.*certificate|certificate.*file for file/);
    expect(notes.join(" ")).toContain("Replace {{tenant}}");
  });

  test.each([
    ["wget http://localhost", "should start with curl"],
    ["curl", "should start with curl|no address"],
    [`curl '${URL}`, "quote"],
    [`curl ${URL} -H`, "ends after -H"],
    [`curl ${URL} -d @body.json`, "in the file body.json"],
    [`curl -I ${URL}`, "HEAD requests are not supported"],
    [`curl -T a.txt ${URL}`, "upload a file"],
  ])("explains_%s", (command, reason) => {
    expect(() => parseCurl(command)).toThrow(new RegExp(reason));
  });

  test("recognizes_a_command", () => {
    expect(isCurl(" curl http://localhost")).toBe(true);
    expect(isCurl("http://localhost/curl x")).toBe(false);
  });
});
