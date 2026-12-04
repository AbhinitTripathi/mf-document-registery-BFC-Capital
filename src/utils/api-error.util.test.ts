// Tests for the ApiError class (api-error.util.ts). Pure code, nothing mocked.

import { describe, expect, it } from "vitest";
import { ApiError } from "./api-error.util";

describe("ApiError", () => {
  it("carries the HTTP status, the error code and the message", () => {
    // WHAT: ApiError.notFound(...) is a real Error with statusCode 404 plus our code and message.
    // WHY:  the central error handler reads these three fields to build the
    //       { error: { code, message } } response, so they must be set correctly.
    const error = ApiError.notFound("SCHEME_NOT_FOUND", "No such scheme");

    expect(error).toBeInstanceOf(Error);
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe("SCHEME_NOT_FOUND");
    expect(error.message).toBe("No such scheme");
  });
});
