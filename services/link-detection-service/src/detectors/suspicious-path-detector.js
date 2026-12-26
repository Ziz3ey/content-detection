const {
  REDIRECT_QUERY_PARAMETERS,
  SUSPICIOUS_PATH_PATTERNS,
} = require("../config/link-detection-config");

// Memeriksa 2 hal: (1) path file konfigurasi sensitif, dan (2) parameter query redirect yang mengarah ke domain/origin lain.
function analyzeSuspiciousPath(parsedUrl) {
  const indicators = [];
  // Cek kecocokan path dengan pola sensitif (/.env, /.git, /wp-config.php).
  const pathRule = SUSPICIOUS_PATH_PATTERNS.find(({ pattern }) =>
    pattern.test(parsedUrl.pathname),
  );
  if (pathRule) {
    indicators.push({
      type: "suspicious_path",
      description:
        "Path URL mengandung nama file atau direktori konfigurasi yang perlu ditinjau.",
    });
  }

  // Periksa setiap parameter query untuk mendeteksi potensi open redirect ke situs eksternal.
  for (const [name, value] of parsedUrl.searchParams) {
    if (!REDIRECT_QUERY_PARAMETERS.includes(name.toLowerCase())) {
      continue;
    }

    // Hanya periksa nilai parameter yang berupa URL absolut HTTP/HTTPS.
    if (!/^https?:\/\//i.test(value)) {
      continue;
    }

    try {
      const target = new URL(value);
      // Jika origin tujuan berbeda dari origin halaman asal, catat sebagai indikator redirect eksternal.
      if (target.origin !== parsedUrl.origin) {
        indicators.push({
          type: "external_redirect_parameter",
          description:
            "Parameter redirect mengandung URL dengan origin berbeda.",
        });
        break;
      }
    } catch {
      // Nilai parameter yang bukan URL valid diabaikan agar tidak menimbulkan false positive.
    }
  }

  return indicators;
}

module.exports = { analyzeSuspiciousPath };
