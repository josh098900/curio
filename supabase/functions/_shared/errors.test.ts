import assert from "node:assert/strict";
import {
  ERROR_CODES,
  FIELD_RULE_MESSAGES,
  HTTP_STATUS as CONTRACT_STATUS,
  parseApiError,
} from "../../../packages/contracts/src/errors.ts";
import {
  errorResponse,
  type FieldRule,
  HTTP_STATUS,
  isErrorCode,
  unauthorized,
} from "./errors.ts";

Deno.test("UT-ERR-05 the copy holds exactly the contract's codes and statuses", () => {
  assert.deepEqual(HTTP_STATUS, CONTRACT_STATUS);
  assert.deepEqual(Object.keys(HTTP_STATUS), [...ERROR_CODES]);
  // Every rule id the contract has a message for is a FieldRule here, and no more.
  const rules: Record<FieldRule, true> = {
    required: true,
    too_short: true,
    too_long: true,
    hidden_characters: true,
    invalid: true,
  };
  assert.deepEqual(Object.keys(rules), Object.keys(FIELD_RULE_MESSAGES));
  assert.ok(isErrorCode("FULL"));
  assert.ok(!isErrorCode("toString"));
  assert.ok(!isErrorCode("PT403"));
});

Deno.test("UT-ERR-05 each code gives its status and the database's body, read by the contract's parser", async () => {
  for (const code of ERROR_CODES) {
    if (code === "INVALID_INPUT") continue;
    const response = errorResponse(code);
    assert.equal(response.status, CONTRACT_STATUS[code], code);
    assert.match(
      response.headers.get("content-type") ?? "",
      /^application\/json/,
    );
    const body = await response.json();
    assert.deepEqual(body, {
      code: `PT${CONTRACT_STATUS[code]}`,
      message: code,
      details: null,
      hint: null,
    });
    assert.equal(parseApiError(body).code, code);
  }
});

Deno.test("UT-ERR-05 INVALID_INPUT carries its field errors in details, as a database error does", async () => {
  const response = errorResponse("INVALID_INPUT", {
    client: "invalid",
    name: "too_long",
  });
  assert.equal(response.status, 422);
  const body = await response.json();
  // PostgREST sends a raised detail as a string holding the JSON.
  assert.equal(body.details, '{"client":"invalid","name":"too_long"}');
  assert.deepEqual(parseApiError(body), {
    code: "INVALID_INPUT",
    message: "Check the highlighted fields",
    fields: { client: "Check this", name: "This is too long" },
  });
});

Deno.test("UT-ERR-05 no CORS headers, and a 401 says nothing more", async () => {
  for (const response of [errorResponse("UNAVAILABLE"), unauthorized()]) {
    for (const name of response.headers.keys()) {
      assert.ok(!name.startsWith("access-control-"), name);
    }
  }
  const response = unauthorized();
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { message: "Unauthorized" });
  // Not a Curio code, so the apps treat it as a refused session.
  assert.equal(parseApiError({ message: "Unauthorized" }).code, null);
});
