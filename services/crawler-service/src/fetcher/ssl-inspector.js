const tls = require("node:tls");
const { URL } = require("node:url");

/**
 * Memetakan kode kesalahan otorisasi TLS menjadi penjelasan bahasa Indonesia
 * yang mudah dipahami petugas dan administrator.
 */
function mapSslAuthError(authError, cert, daysRemaining, hostname) {
  switch (authError) {
    case "CERT_HAS_EXPIRED": {
      const expiredDaysText =
        typeof daysRemaining === "number" && daysRemaining < 0
          ? ` (telah lewat ${Math.abs(daysRemaining)} hari)`
          : "";
      return {
        code: "CERT_HAS_EXPIRED",
        title: "Sertifikat SSL Kedaluwarsa (Expired)",
        message: `Sertifikat SSL situs web telah habis masa berlakunya sejak ${cert?.valid_to || "waktu lampau"}${expiredDaysText}. Kondisi ini memicu peringatan browser 'Your connection is not private'.`,
        severity: "high",
      };
    }
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "SELF_SIGNED_CERT_IN_CHAIN":
      return {
        code: authError,
        title: "Sertifikat Ditandatangani Sendiri (Self-Signed)",
        message:
          "Sertifikat SSL ditandatangani sendiri dan tidak diterbitkan oleh Otoritas Sertifikat (Certificate Authority) tepercaya.",
        severity: "high",
      };
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
      return {
        code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
        title: "Otoritas Penerbit Sertifikat Tidak Dikenal",
        message:
          "Rantai sertifikat tidak dapat diverifikasi oleh CA tepercaya. Penerbit sertifikat tidak dikenali oleh sistem.",
        severity: "high",
      };
    case "ERR_TLS_CERT_ALTNAME_INVALID":
    case "CERT_COMMON_NAME_INVALID":
      return {
        code: "CERT_HOSTNAME_MISMATCH",
        title: "Nama Domain Tidak Sesuai Sertifikat",
        message: `Nama domain pada sertifikat (${cert?.subject?.CN || "sertifikat"}) tidak cocok dengan hostname URL tujuan (${hostname}).`,
        severity: "medium",
      };
    case "CERT_NOT_YET_VALID":
      return {
        code: "CERT_NOT_YET_VALID",
        title: "Sertifikat Belum Memasuki Masa Berlaku",
        message: `Sertifikat SSL belum aktif. Tanggal mulai berlaku adalah ${cert?.valid_from || "masa mendatang"}.`,
        severity: "medium",
      };
    case "CERT_REVOKED":
      return {
        code: "CERT_REVOKED",
        title: "Sertifikat SSL Telah Dicabut (Revoked)",
        message:
          "Sertifikat SSL telah dicabut oleh Otoritas Sertifikat penerbit karena alasan keamanan.",
        severity: "high",
      };
    default:
      return {
        code: authError || "SSL_INVALID",
        title: "Peringatan Keamanan SSL/TLS (Koneksi Tidak Privat)",
        message: `Pemeriksaan keamanan SSL mendeteksi kendala sertifikat: ${authError || "Sertifikat tidak tepercaya"}.`,
        severity: "medium",
      };
  }
}

/**
 * Memeriksa status sertifikat SSL/TLS dari URL target menggunakan node:tls.
 * Mendeteksi kondisi kedaluwarsa, self-signed, invalid CA, maupun domain mismatch.
 *
 * @param {string} targetUrl - URL target yang akan diperiksa
 * @param {number} [timeoutMs=5000] - Batas waktu koneksi TLS handshake
 * @returns {Promise<{ isHttps: boolean, valid: boolean, warning: object|null, certInfo: object|null }>}
 */
function inspectSslCertificate(targetUrl, timeoutMs = 5000) {
  return new Promise((resolve) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(targetUrl);
    } catch {
      return resolve({
        isHttps: false,
        valid: false,
        warning: {
          code: "INVALID_URL",
          title: "Format URL Tidak Valid",
          message: "Alamat URL tidak dapat diurai.",
          severity: "low",
        },
        certInfo: null,
      });
    }

    if (parsedUrl.protocol !== "https:") {
      return resolve({
        isHttps: false,
        valid: false,
        warning: {
          code: "INSECURE_HTTP",
          title: "Koneksi Tidak Terenkripsi (HTTP Biasa)",
          message:
            "Situs web diakses melalui protokol HTTP biasa tanpa enkripsi SSL/TLS, sehingga rentan penyadapan data pada jaringan.",
          severity: "medium",
        },
        certInfo: null,
      });
    }

    const hostname = parsedUrl.hostname;
    const port = parsedUrl.port ? parseInt(parsedUrl.port, 10) : 443;

    let finished = false;
    const complete = (result) => {
      if (finished) return;
      finished = true;
      try {
        socket.destroy();
      } catch {
        // Abaikan galat penutupan socket
      }
      resolve(result);
    };

    const socket = tls.connect(
      port,
      hostname,
      {
        servername: hostname,
        rejectUnauthorized: false,
        timeout: timeoutMs,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = Boolean(socket.authorized);
          const authError = socket.authorizationError || null;

          const hasCert = Boolean(cert && Object.keys(cert).length > 0);
          if (!hasCert) {
            return complete({
              isHttps: true,
              valid: false,
              warning: {
                code: "NO_CERTIFICATE",
                title: "Server Tidak Mengirimkan Sertifikat SSL",
                message: "Server target tidak menyediakan sertifikat SSL/TLS pada saat handshake.",
                severity: "high",
              },
              certInfo: null,
            });
          }

          let daysRemaining = null;
          if (cert.valid_to) {
            const validToDate = new Date(cert.valid_to);
            if (!Number.isNaN(validToDate.getTime())) {
              daysRemaining = Math.round((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
            }
          }

          const certInfo = {
            subject: cert.subject?.CN || cert.subject?.O || hostname,
            issuer: cert.issuer?.O || cert.issuer?.CN || "Tidak Diketahui",
            validFrom: cert.valid_from || null,
            validTo: cert.valid_to || null,
            daysRemaining,
            authorized,
            authError,
          };

          if (!authorized || authError) {
            const warning = mapSslAuthError(authError, cert, daysRemaining, hostname);
            return complete({
              isHttps: true,
              valid: false,
              warning: {
                ...warning,
                issuer: certInfo.issuer,
                subject: certInfo.subject,
                validTo: certInfo.validTo,
                daysRemaining: certInfo.daysRemaining,
              },
              certInfo,
            });
          }

          // Sertifikat valid, tetapi periksa apakah mendekati kedaluwarsa (<= 14 hari)
          if (typeof daysRemaining === "number" && daysRemaining > 0 && daysRemaining <= 14) {
            return complete({
              isHttps: true,
              valid: true,
              warning: {
                code: "CERT_EXPIRING_SOON",
                title: "Sertifikat SSL Segera Kedaluwarsa",
                message: `Sertifikat SSL valid namun akan habis masa berlakunya dalam ${daysRemaining} hari ke depan (${cert.valid_to}).`,
                severity: "low",
                issuer: certInfo.issuer,
                subject: certInfo.subject,
                validTo: certInfo.validTo,
                daysRemaining: certInfo.daysRemaining,
              },
              certInfo,
            });
          }

          return complete({
            isHttps: true,
            valid: true,
            warning: null,
            certInfo,
          });
        } catch (inspectErr) {
          return complete({
            isHttps: true,
            valid: false,
            warning: {
              code: "SSL_INSPECT_ERROR",
              title: "Pemeriksaan Sertifikat Terkendala",
              message: inspectErr.message || "Gagal membaca struktur sertifikat SSL.",
              severity: "low",
            },
            certInfo: null,
          });
        }
      },
    );

    socket.on("error", (err) => {
      const code = err.code || "TLS_CONNECTION_ERROR";
      complete({
        isHttps: true,
        valid: false,
        warning: {
          code,
          title: "Koneksi TLS/SSL Gagal",
          message: err.message || "Gagal membangun koneksi aman TLS ke server target.",
          severity: "high",
        },
        certInfo: null,
      });
    });

    socket.on("timeout", () => {
      complete({
        isHttps: true,
        valid: false,
        warning: {
          code: "TLS_HANDSHAKE_TIMEOUT",
          title: "Batas Waktu TLS Handshake Habis",
          message: "Server target tidak menyelesaikan negosiasi TLS dalam batas waktu.",
          severity: "medium",
        },
        certInfo: null,
      });
    });
  });
}

function isSslErrorCode(code = "") {
  if (!code) return false;
  const known = [
    "CERT_HAS_EXPIRED",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "ERR_TLS_CERT_ALTNAME_INVALID",
    "CERT_COMMON_NAME_INVALID",
    "CERT_NOT_YET_VALID",
    "CERT_REVOKED",
    "ERR_SSL_PROTOCOL_ERROR",
    "SSLV3_ALERT_CERTIFICATE_EXPIRED",
    "UNABLE_TO_GET_ISSUER_CERT",
    "UNABLE_TO_GET_CRL",
    "UNABLE_TO_DECRYPT_CERT_SIGNATURE",
    "UNABLE_TO_DECODE_ISSUER_PUBLIC_KEY",
    "CERT_SIGNATURE_FAILURE",
  ];
  return known.includes(code);
}

module.exports = {
  inspectSslCertificate,
  isSslErrorCode,
  mapSslAuthError,
};
