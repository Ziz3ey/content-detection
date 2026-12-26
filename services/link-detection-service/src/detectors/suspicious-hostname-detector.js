const { MIN_SUSPICIOUS_HYPHENS } = require("../config/link-detection-config");

// Mendeteksi hostname tidak lazim: memakai punycode (rawan domain tiruan/homograph) atau banyak tanda hubung (- >= 3).
function analyzeSuspiciousHostname(parsedUrl) {
  const labels = parsedUrl.hostname.toLowerCase().split(".");
  // Cek label internasionalisasi punycode (diawali "xn--").
  const hasPunycodeLabel = labels.some((label) => label.startsWith("xn--"));
  // Cek label yang mengandung tanda hubung terlalu banyak (umum pada domain phishing/judi).
  const hasManyHyphens = labels.some(
    (label) => (label.match(/-/g) || []).length >= MIN_SUSPICIOUS_HYPHENS,
  );

  if (!hasPunycodeLabel && !hasManyHyphens) {
    return null;
  }

  return {
    type: "unusual_hostname",
    description:
      "Hostname memiliki label punycode atau banyak tanda hubung yang perlu ditinjau.",
  };
}

module.exports = { analyzeSuspiciousHostname };
