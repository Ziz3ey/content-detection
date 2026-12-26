const {
  LONG_URL_INDICATOR_RATIO,
  MAX_URL_LENGTH,
} = require("../config/link-detection-config");

// Mendeteksi URL yang sangat panjang (> 75% dari 2048 = 1536 karakter), umum dipakai untuk menyamarkan tujuan asli.
function analyzeUrlLength(inputUrl) {
  if (inputUrl.length <= MAX_URL_LENGTH * LONG_URL_INDICATOR_RATIO) {
    return null;
  }

  return {
    type: "long_url",
    description: "URL melewati ambang indikator panjang yang dikonfigurasi.",
  };
}

module.exports = { analyzeUrlLength };
