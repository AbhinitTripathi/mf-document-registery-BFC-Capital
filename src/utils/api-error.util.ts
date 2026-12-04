// The one error type the API throws on purpose. The central error handler turns
// it into { "error": { "code", "message" } } with the right HTTP status.
export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    // Short machine-readable code clients can switch on, e.g. "SCHEME_NOT_FOUND".
    public readonly code: string,
    message: string,
    // Optional extra info, e.g. which request fields failed validation.
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  // Shortcuts so call sites read as ApiError.notFound("SCHEME_NOT_FOUND", "...").
  static badRequest(code: string, message: string, details?: unknown) {
    return new ApiError(400, code, message, details);
  }
  static unauthorized(code: string, message: string) {
    return new ApiError(401, code, message);
  }
  static forbidden(code: string, message: string) {
    return new ApiError(403, code, message);
  }
  static notFound(code: string, message: string) {
    return new ApiError(404, code, message);
  }
  static conflict(code: string, message: string) {
    return new ApiError(409, code, message);
  }
  static tooManyRequests(code: string, message: string) {
    return new ApiError(429, code, message);
  }
  static internal(message = "Something went wrong") {
    return new ApiError(500, "INTERNAL_ERROR", message);
  }
}
