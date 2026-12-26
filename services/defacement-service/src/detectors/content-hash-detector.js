const { hashContent } = require("../utils/hash-content");

// Membandingkan nilai hash teks halaman saat ini dan baseline untuk mendeteksi perubahan konten.
function analyzeContentHash(currentText, baselineText) {
  const currentHash = hashContent(currentText);
  const baselineHash = hashContent(baselineText);

  if (currentHash === baselineHash) {
    return null;
  }

  return {
    type: "content_change",
    detected: true,
    description: "Representasi text halaman berbeda dari baseline.",
  };
}

module.exports = { analyzeContentHash };
