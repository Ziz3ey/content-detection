const { isIP } = require("node:net");

// Mendeteksi tautan yang memakai alamat IP langsung (IPv4/IPv6) alih-alih nama domain resmi.
function analyzeIpHostname(parsedUrl) {
  // Hapus tanda kurung siku pada format IPv6 (misal: [::1]) lalu validasi dengan isIP bawaan Node.js.
  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, "");
  if (isIP(hostname) === 0) {
    return null;
  }

  return {
    type: "ip_hostname",
    description:
      "Hostname menggunakan alamat IP; ini merupakan indikator untuk ditinjau.",
  };
}

module.exports = { analyzeIpHostname };
