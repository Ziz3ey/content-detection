class HttpError extends Error {
  constructor(statusCode, code, message, headers = null) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.headers = headers;
  }
}

module.exports = { HttpError };
