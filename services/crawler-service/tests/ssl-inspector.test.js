const test = require("node:test");
const assert = require("node:assert/strict");
const {
  inspectSslCertificate,
  isSslErrorCode,
  mapSslAuthError,
} = require("../src/fetcher/ssl-inspector");

test("isSslErrorCode accurately identifies common SSL error codes", () => {
  assert.equal(isSslErrorCode("CERT_HAS_EXPIRED"), true);
  assert.equal(isSslErrorCode("DEPTH_ZERO_SELF_SIGNED_CERT"), true);
  assert.equal(isSslErrorCode("UNABLE_TO_VERIFY_LEAF_SIGNATURE"), true);
  assert.equal(isSslErrorCode("ECONNREFUSED"), false);
  assert.equal(isSslErrorCode("ENOTFOUND"), false);
  assert.equal(isSslErrorCode(""), false);
});

test("mapSslAuthError maps expired certificates with days passed", () => {
  const result = mapSslAuthError(
    "CERT_HAS_EXPIRED",
    { valid_to: "Nov 13 23:59:59 2026 GMT" },
    -10,
    "frs.uts.ac.id",
  );
  assert.equal(result.code, "CERT_HAS_EXPIRED");
  assert.match(result.title, /Kedaluwarsa/i);
  assert.match(result.message, /10 hari/);
  assert.equal(result.severity, "high");
});

test("mapSslAuthError maps self-signed certificates", () => {
  const result = mapSslAuthError(
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    null,
    null,
    "example.local",
  );
  assert.equal(result.code, "DEPTH_ZERO_SELF_SIGNED_CERT");
  assert.match(result.title, /Self-Signed/i);
  assert.equal(result.severity, "high");
});

test("inspectSslCertificate flags HTTP plain URLs as INSECURE_HTTP", async () => {
  const result = await inspectSslCertificate("http://example.com");
  assert.equal(result.isHttps, false);
  assert.equal(result.valid, false);
  assert.equal(result.warning.code, "INSECURE_HTTP");
  assert.match(result.warning.title, /Tidak Terenkripsi/i);
});
