/**
 * remediationGuides.js
 * Panduan solusi teknis yang jelas dan rinci bagi petugas Diskominfotik/OPD
 * untuk menemukan, memverifikasi, dan menangani setiap jenis indikasi temuan.
 */

export function getTextRemediationGuide(categoryKey = "", keyword = "", loc = {}) {
  const lower = String(categoryKey).toLowerCase();
  const targetWord = keyword || "kata kunci terindikasi";
  const lineInfo = loc?.line ? `baris HTML ${loc.line}` : "bagian kode yang ditandai";
  const selectorInfo = loc?.selector ? `elemen "${loc.selector}"` : "bagian isi halaman";

  if (lower.includes("gambling") || lower.includes("judi")) {
    return {
      title: "Panduan Penanganan Indikasi Judi Online",
      urgency: "Tinggi",
      summary: `Ditemukan pola promosi/kata kunci judi online ("${targetWord}") pada ${selectorInfo} (${lineInfo}).`,
      quickCheck: `Tekan Ctrl+F pada browser lalu ketik "${targetWord}", atau klik tombol "Lihat Blok Kode" untuk langsung menuju ${lineInfo}.`,
      steps: [
        `Buka link "Buka & Sorot Teks" untuk melompat otomatis ke kalimat yang mengandung "${targetWord}" pada halaman web. Jika tidak terlihat di tampilan normal (kemungkinan disembunyikan dengan CSS display:none atau komentar HTML), gunakan tombol "Lihat Blok Kode".`,
        `Verifikasi sumber unggahan: apakah artikel/berita ini merupakan siaran pers atau edukasi resmi dari Diskominfotik (mis. kampanye berantas judi online)? Jika resmi, klik tombol "Tandai Konten Resmi Diskominfotik" agar masuk daftar pengecualian.`,
        `Jika bukan konten resmi (susupan/SEO spam), catat URL lengkap, waktu temuan, dan salin potongan HTML di sekitar ${lineInfo} sebagai barang bukti laporan insiden.`,
        `Login ke panel CMS/Admin website OPD atau akses server (cPanel/SSH/FTP). Cari halaman terkait ${loc?.path || "/"} atau lakukan pencarian global kata "${targetWord}" di database (tabel postingan/halaman/menu/widget).`,
        `Hapus konten/elemen/skrip sisipan tersebut. Periksa juga file PHP asing atau backdoor (mis. di folder wp-content/uploads, theme header.php, footer.php, atau index.php) serta file .htaccess yang mungkin melakukan cloaking.`,
        `Ganti seluruh kata sandi admin CMS, database, dan hosting dengan sandi kuat. Perbarui versi CMS/plugin/tema, lalu lakukan pemindaian ulang di dashboard ini untuk memastikan indikasi sudah bersih.`,
      ],
    };
  }

  if (lower.includes("porn") || lower.includes("porno")) {
    return {
      title: "Panduan Penanganan Indikasi Pornografi",
      urgency: "Tinggi",
      summary: `Ditemukan kata kunci/konten mengarah ke pornografi ("${targetWord}") pada ${selectorInfo} (${lineInfo}).`,
      quickCheck: `Gunakan tombol "Buka & Sorot Teks" atau tekan Ctrl+F dengan kata "${targetWord}" pada kode sumber (${lineInfo}).`,
      steps: [
        `Buka link sorotan langsung ke halaman untuk memeriksa konteks kalimat di sekitar "${targetWord}". Periksa apakah kata tersebut berada di teks berita, komentar pengunjung, atribut gambar (alt/title), atau blok tersembunyi.`,
        `Pastikan apakah konten ini diunggah resmi oleh Diskominfotik (mis. himbauan/berita literasi digital tentang bahaya pornografi). Jika resmi, gunakan fitur "Tandai Konten Resmi Diskominfotik".`,
        `Apabila bukan unggahan resmi, segera dokumentasikan URL, tangkapan layar, dan blok kode ${lineInfo} untuk laporan ke tim CSIRT/pengelola OPD.`,
        `Masuk ke CMS/admin situs OPD dan periksa bagian postingan, kolom komentar, widget, atau galeri media terkait ${loc?.path || "/"}. Nonaktifkan atau hapus konten/tautan ilegal tersebut.`,
        `Jika halaman tidak muncul di CMS (disisipkan langsung di file server), periksa file template HTML/PHP pada ${selectorInfo} dan bersihkan kode berbahaya atau redirect tersembunyi.`,
        `Segera reset kata sandi akun editor/admin yang mencurigakan, perketat moderasi komentar publik, lalu jalankan pemindaian ulang untuk verifikasi akhir.`,
      ],
    };
  }

  if (lower.includes("fraud") || lower.includes("tipu") || lower.includes("phish")) {
    return {
      title: "Panduan Penanganan Indikasi Penipuan / Phishing",
      urgency: "Tinggi",
      summary: `Ditemukan indikasi penipuan atau phishing ("${targetWord}") pada ${selectorInfo} (${lineInfo}).`,
      quickCheck: `Cek bagian formulir, tautan eksternal, atau ajakan mengisi data sensitif di sekitar ${lineInfo}.`,
      steps: [
        `Klik "Buka & Sorot Teks" atau "Lihat Blok Kode" untuk melihat konteks lengkap sekitar "${targetWord}" di ${lineInfo}.`,
        `Verifikasi apakah informasi tersebut adalah peringatan resmi anti-penipuan dari Diskominfotik/OPD. Jika ya, tandai sebagai "Konten Resmi Diskominfotik".`,
        `Jika terindikasi halaman phishing/penipuan palsu (meminta OTP, PIN, nomor rekening, atau login palsu), segera koordinasikan penonaktifan sementara halaman tersebut dengan admin OPD.`,
        `Periksa atribut href/action pada form atau tombol yang ada di sekitar ${selectorInfo} — pastikan data tidak dikirim ke domain eksternal mencurigakan.`,
        `Hapus halaman atau skrip palsu, audit log akses admin CMS/server untuk melihat IP pengunggah, dan perbarui kredensial akses serta SSL/TLS website.`,
        `Jalankan pemindaian ulang dan laporkan ke CSIRT Kabupaten Sumbawa bila ditemukan pencurian kredensial.`,
      ],
    };
  }

  return {
    title: "Panduan Verifikasi & Penanganan Temuan Teks",
    urgency: "Sedang",
    summary: `Ditemukan kecocokan kata kunci "${targetWord}" pada ${selectorInfo} (${lineInfo}).`,
    quickCheck: `Klik "Lihat Blok Kode" untuk melihat potongan HTML sekitar ${lineInfo} secara langsung.`,
    steps: [
      `Buka halaman web menggunakan tombol "Buka & Sorot Teks" untuk membaca konteks kalimat asli.`,
      `Cek apakah konten tersebut merupakan publikasi resmi Diskominfotik/OPD. Jika resmi, tandai sebagai pengecualian resmi agar tidak memicu alarm berulang.`,
      `Jika mencurigakan, periksa ${selectorInfo} pada ${lineInfo} di editor CMS atau file template server, hapus konten sisipan, dan lakukan pemindaian ulang.`,
    ],
  };
}

export function getLinkRemediationGuide(anomalyType = "", targetUrl = "", loc = {}) {
  const lineInfo = loc?.line ? `baris HTML ${loc.line}` : "lokasi tag <a> / <meta>";
  const baseSteps = [
    `Klik "Lihat Blok Kode" untuk memeriksa tag tautan (<a> atau <meta refresh>) pada ${lineInfo} beserta teks jangkar dan atribut href-nya.`,
    `JANGAN memasukkan kredensial atau mengunduh berkas saat membuka tautan mencurigakan (${targetUrl || "URL tujuan"}). Periksa tujuan domain terlebih dahulu.`,
    `Tentukan apakah tautan memang sengaja dipasang oleh pengelola resmi OPD/Diskominfotik. Jika resmi (mis. portal mitra pemerintah), daftarkan pada pengecualian resmi.`,
    `Jika tautan tidak dikenal atau mengarah ke judi/phishing/malware, login ke CMS/server OPD lalu hapus atau perbaiki tag tautan pada ${loc?.selector || "bagian terkait"} di halaman ${loc?.path || "/"}.`,
    `Periksa apakah tautan muncul otomatis di footer/sidebar (kemungkinan file tema atau widget telah disusupi) dan bersihkan kode inject/obfuscation.`,
    `Lakukan pemindaian ulang setelah perbaikan selesai.`,
  ];

  const titles = {
    url_credentials: "Kredensial Tertanam pada URL (Sangat Berisiko)",
    external_redirect_parameter: "Parameter Pengalihan ke Domain Eksternal",
    ip_hostname: "Tautan Mengarah ke Alamat IP Mentah",
    suspicious_path: "Path URL Mengandung Pola Berbahaya",
    encoded_url_structure: "Struktur URL Terenkode (Potensi Penyamaran)",
    unusual_hostname: "Domain Tidak Lazim / Potensi Punycode",
    many_subdomains: "Subdomain Berlebihan",
    long_url: "Panjang URL Tidak Wajar",
    blacklisted: "Tautan Masuk Daftar Hitam / Pantau",
  };

  return {
    title: titles[anomalyType] || "Panduan Penanganan Tautan Mencurigakan",
    urgency:
      anomalyType === "url_credentials" ||
      anomalyType === "external_redirect_parameter" ||
      anomalyType === "suspicious_path" ||
      anomalyType === "blacklisted"
        ? "Tinggi"
        : "Sedang",
    summary: `Tautan keluar "${targetUrl || "-"}" ditemukan pada ${loc?.selector || "elemen halaman"} (${lineInfo}).`,
    quickCheck: `Cari atribut href="${targetUrl || ""}" pada ${lineInfo} melalui tombol "Lihat Blok Kode" atau Inspect Element (F12).`,
    steps: baseSteps,
  };
}

export function getDefacementRemediationGuide(type = "", loc = {}) {
  const lineInfo = loc?.line ? `baris HTML ${loc.line}` : "bagian dokumen HTML";
  return {
    title:
      type === "title_mismatch"
        ? "Panduan Penanganan Perubahan Judul (<title>)"
        : type === "content_change"
          ? "Panduan Penanganan Perubahan Struktur/Konten"
          : "Panduan Penanganan Pola Defacement / Peretasan",
    urgency: "Tinggi",
    summary: `Halaman mengalami perubahan signifikan dibandingkan baseline resmi pada ${loc?.selector || "body"} (${lineInfo}).`,
    quickCheck: `Bandingkan isi halaman saat ini dengan baseline acuan dan cek ${lineInfo} melalui "Lihat Blok Kode".`,
    steps: [
      `Verifikasi terlebih dahulu apakah OPD baru saja melakukan pembaruan tampilan/redesign atau pergantian judul resmi. Jika perubahan sah, perbarui "Baseline HTML" pada menu Manajemen Situs.`,
      `Jika perubahan tidak sah (defacement), segera catat waktu kejadian, simpan bukti HTML melalui tombol "Lihat Blok Kode", dan aktifkan halaman pemeliharaan sementara (maintenance mode) jika perlu.`,
      `Periksa file index utama (index.php / index.html), header, dan template pada server untuk melihat file mana yang terakhir dimodifikasi.`,
      `Pulihkan file website dari cadangan (backup) bersih terbaru sebelum insiden terjadi.`,
      `Audit log server/CMS (access log & error log) untuk menemukan celah masuk (mis. password lemah, upload shell, atau plugin rentan), tutup celah tersebut, lalu ganti seluruh password akses.`,
      `Jalankan pemindaian ulang di dashboard untuk memastikan halaman sudah kembali sesuai baseline.`,
    ],
  };
}

export function getOfficialExceptionGuide(exceptionInfo) {
  return {
    title: "Konten Resmi Diskominfotik (Dikecualikan)",
    urgency: "Info",
    summary: `Halaman ini tetap menampilkan kata kunci indikator, namun telah ditandai sebagai konten resmi yang diunggah oleh ${exceptionInfo?.uploaderUnit || "Diskominfotik"}.`,
    steps: [
      "Tidak diperlukan tindakan penghapusan atau pembersihan karena konten telah diverifikasi sebagai unggahan resmi instansi.",
      `Alasan pengecualian: ${exceptionInfo?.reason || "Konten edukasi/publikasi resmi Diskominfotik."}`,
      "Tetap lakukan peninjauan berkala apabila halaman dapat diedit oleh publik (mis. kolom komentar) untuk mencegah penyusupan.",
      "Jika di kemudian hari halaman ini tidak lagi relevan atau terindikasi disusupi konten baru di luar unggahan resmi, cabut pengecualian melalui menu 'Pengecualian Resmi'.",
    ],
  };
}
