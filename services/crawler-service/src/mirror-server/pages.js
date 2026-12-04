// Koleksi Halaman Nyata Mirror Resmi Pemkab Sumbawa untuk Pengujian Akademis
const { OPD_SITES } = require("./opd-catalog");

const CSS_STYLE = `
  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 0; padding: 0; background-color: #f8fafc; color: #1e293b; line-height: 1.6; }
  header { background: linear-gradient(135deg, #1e3a8a, #0369a1); color: white; padding: 20px 40px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); }
  .top-info { font-size: 13px; opacity: 0.9; margin-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.2); padding-bottom: 5px; }
  .brand { display: flex; align-items: center; justify-content: space-between; }
  .brand h1 { margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -0.5px; }
  .brand p { margin: 4px 0 0; font-size: 14px; opacity: 0.95; }
  nav { background-color: #0f172a; padding: 10px 40px; display: flex; gap: 20px; flex-wrap: wrap; }
  nav a { color: #f1f5f9; text-decoration: none; font-size: 14px; font-weight: 500; transition: color 0.2s; }
  nav a:hover { color: #38bdf8; }
  .container { max-width: 1000px; margin: 30px auto; padding: 0 20px; }
  .card { background: white; padding: 30px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); margin-bottom: 25px; border: 1px solid #e2e8f0; }
  h2 { color: #0f172a; font-size: 22px; border-bottom: 2px solid #38bdf8; padding-bottom: 8px; margin-top: 0; }
  h3 { color: #1e3a8a; font-size: 18px; margin-top: 20px; }
  ul { padding-left: 20px; }
  li { margin-bottom: 8px; }
  .news-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; margin-top: 20px; }
  .news-item { border: 1px solid #cbd5e1; border-radius: 6px; padding: 18px; background: #fff; transition: transform 0.2s; }
  .news-item:hover { transform: translateY(-2px); box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
  .news-item h4 { margin: 0 0 10px; font-size: 16px; color: #0284c7; }
  .news-item a { color: #0284c7; font-weight: 600; text-decoration: none; display: inline-block; margin-top: 10px; }
  .news-item a:hover { text-decoration: underline; }
  footer { background-color: #0f172a; color: #94a3b8; text-align: center; padding: 25px; font-size: 13px; margin-top: 50px; border-top: 1px solid #334155; }
  .badge { display: inline-block; padding: 4px 10px; background-color: #e0f2fe; color: #0369a1; border-radius: 4px; font-size: 12px; font-weight: 600; margin-bottom: 15px; }
`;

function renderLayout(title, content) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} - Pemerintah Kabupaten Sumbawa</title>
  <meta name="description" content="Portal Resmi Pemerintah Kabupaten Sumbawa - Sabalong Samalewa">
  <meta name="author" content="Dinas Komunikasi Informatika Statistik dan Persandian Kab. Sumbawa">
  <style>${CSS_STYLE}</style>
</head>
<body>
  <header>
    <div class="top-info">
      Pemerintah Kabupaten Sumbawa - Sabalong Samalewa | Jl. Garuda No. 1, Sumbawa Besar, NTB 84311
    </div>
    <div class="brand">
      <div>
        <h1>Pemerintah Kabupaten Sumbawa</h1>
        <p>Portal Resmi Pelayanan Informasi Publik dan Pemerintahan Daerah</p>
      </div>
      <div class="badge">Simulasi Staging Riset Akademik</div>
    </div>
  </header>

  <nav>
    <a href="/">Beranda</a>
    <a href="/profil">Profil Daerah</a>
    <a href="/visi-misi">Visi &amp; Misi</a>
    <a href="/layanan">Layanan Publik</a>
    <a href="/berita">Berita &amp; Artikel</a>
    <a href="/opd/diskominfotik">Diskominfotiksandi</a>
    <a href="/opd/bappeda">Bappeda</a>
    <a href="/opd/dikes">Dinas Kesehatan</a>
    <a href="/opd/pupr">Dinas PUPR</a>
    <a href="/kontak">Hubungi Kami</a>
  </nav>

  <main class="container">
    ${content}
  </main>

  <footer>
    <p>&copy; 2026 Pemerintah Kabupaten Sumbawa. Hak Cipta Dilindungi Undang-Undang.</p>
    <p>Dikelola bersama Dinas Komunikasi, Informatika, Statistik dan Persandian (DKISS) Kabupaten Sumbawa.</p>
  </footer>
</body>
</html>`;
}

const PAGES = {
  "/": renderLayout(
    "Beranda Utama Portal Resmi",
    `<div class="card">
      <span class="badge">Selamat Datang</span>
      <h2>Portal Informasi Resmi Kabupaten Sumbawa</h2>
      <p>Selamat datang di Portal Resmi Pemerintah Kabupaten Sumbawa. Portal ini menyajikan informasi kebijakan kedinasan, potensi daerah, transparansi anggaran, pariwisata, dan pelayanan publik berbasis elektronik yang diselenggarakan oleh Pemerintah Kabupaten Sumbawa.</p>
      <p>Melalui sistem tata kelola pemerintahan yang akuntabel dan berbasis digital, Pemkab Sumbawa berkomitmen menghadirkan layanan terbaik bagi seluruh elemen masyarakat.</p>
    </div>

    <div class="card">
      <h2>Berita &amp; Informasi Terkini Daerah</h2>
      <div class="news-grid">
        <div class="news-item">
          <h4>Pelaksanaan Program Pelayanan Terpadu Tahun 2026</h4>
          <p>Pemerintah Kabupaten Sumbawa terus meningkatkan kualitas pelayanan perizinan dan kependudukan secara terpadu dan cepat.</p>
          <a href="/berita/pelayanan-terpadu">Baca Selengkapnya &rarr;</a>
        </div>
        <div class="news-item">
          <h4>Rapat Evaluasi Kinerja dan Akuntabilitas RPJMD</h4>
          <p>Bappeda dan Inspektorat menggelar rapat koordinasi berkala guna memantau capaian target pembangunan jangka menengah daerah.</p>
          <a href="/berita/evaluasi-kinerja">Baca Selengkapnya &rarr;</a>
        </div>
        <div class="news-item">
          <h4>Transformasi SPBE dan Keamanan Informasi Daerah</h4>
          <p>Diskominfotiksandi menggalakkan literasi keamanan siber dan pengawasan konten digital pada seluruh domain OPD Pemkab.</p>
          <a href="/opd/diskominfotik">Lihat Layanan Diskominfotik &rarr;</a>
        </div>
      </div>
    </div>`
  ),

  "/profil": renderLayout(
    "Profil Instansi & Daerah",
    `<div class="card">
      <h2>Profil Wilayah Kabupaten Sumbawa</h2>
      <p>Kabupaten Sumbawa adalah salah satu kabupaten di Provinsi Nusa Tenggara Barat, Indonesia. Ibukota kabupaten ini terletak di Sumbawa Besar. Kabupaten Sumbawa memiliki kekayaan alam yang melimpah di sektor pertanian, kelautan, peternakan, serta pariwisata bahari dan budaya.</p>
      <h3>Motto Daerah: Sabalong Samalewa</h3>
      <p>Falsafah luhur "Sabalong Samalewa" bermakna membangun dan menata kehidupan masyarakat secara harmonis, serasi, dan seimbang antara lahiriah dan batiniah.</p>
      <h3>Struktur Pemerintahan</h3>
      <p>Pemerintahan Kabupaten Sumbawa dipimpin oleh Bupati dan Wakil Bupati, didukung oleh Sekretariat Daerah, 24 Dinas Daerah, 5 Badan Daerah, serta 24 Kecamatan di seluruh wilayah kabupaten.</p>
      <p>Informasi lebih lanjut dapat dilihat pada tautan <a href="/visi-misi">Visi &amp; Misi Daerah</a> dan <a href="/layanan">Katalog Layanan Publik</a>.</p>
    </div>`
  ),

  "/visi-misi": renderLayout(
    "Visi dan Misi Daerah",
    `<div class="card">
      <h2>Visi dan Misi Kabupaten Sumbawa</h2>
      <h3>Visi Kabupaten Sumbawa</h3>
      <p><em>"Terwujudnya Sumbawa yang Maju, Sejahtera, Berkeadaban, dan Berkelanjutan Berbasis Keunggulan Sumber Daya Lokal."</em></p>
      <h3>Misi Pembangunan Daerah</h3>
      <ul>
        <li><strong>Misi 1:</strong> Meningkatkan kualitas sumber daya manusia yang berkarakter, unggul, dan berdaya saing global.</li>
        <li><strong>Misi 2:</strong> Mempercepat pertumbuhan ekonomi inklusif berbasis pertanian modern, pariwisata, dan industri kreatif.</li>
        <li><strong>Misi 3:</strong> Meningkatkan tata kelola pemerintahan yang bersih, transparan, akuntabel, dan berbasis Sistem Pemerintahan Berbasis Elektronik (SPBE).</li>
        <li><strong>Misi 4:</strong> Memeratakan pembangunan infrastruktur yang terintegrasi dan berwawasan lingkungan lestari.</li>
      </ul>
      <p>Kunjungi <a href="/profil">Profil Daerah</a> untuk melihat sejarah dan struktur instansi, atau kembali ke <a href="/">Beranda</a>.</p>
    </div>`
  ),

  "/layanan": renderLayout(
    "Layanan Publik Terpadu",
    `<div class="card">
      <h2>Layanan Publik Pemerintah Kabupaten Sumbawa</h2>
      <p>Pemerintah Kabupaten Sumbawa menyediakan berbagai kanal layanan publik yang dapat diakses oleh masyarakat secara langsung maupun online:</p>
      <ul>
        <li><strong>Layanan Administrasi Kependudukan:</strong> Pengurusan KTP-el, Kartu Keluarga, Akta Kelahiran melalui Dinas Dukcapil.</li>
        <li><strong>Layanan Perizinan Berusaha (PTSP):</strong> Pengurusan Nomor Induk Berusaha (NIB) dan izin operasional terpadu satu pintu.</li>
        <li><strong>Layanan Kesehatan Terpadu:</strong> Pelayanan rujukan BPJS, rawat jalan, dan fasilitas Puskesmas melalui <a href="/opd/dikes">Dinas Kesehatan</a>.</li>
        <li><strong>Kanal Pengaduan Online:</strong> Saluran aspirasi dan pengaduan pelayanan publik (SP4N-LAPOR!) yang terintegrasi langsung dengan <a href="/opd/diskominfotik">Diskominfotiksandi</a>.</li>
      </ul>
      <p>Untuk pertanyaan dan konsultasi layanan, silakan hubungi kami di <a href="/kontak">Halaman Kontak Resmi</a>.</p>
    </div>`
  ),

  "/berita": renderLayout(
    "Indeks Berita dan Artikel",
    `<div class="card">
      <h2>Berita &amp; Siaran Pers Pemerintah Kabupaten Sumbawa</h2>
      <p>Kumpulan rilis resmi dan informasi liputan kegiatan kedinasan Pemerintah Kabupaten Sumbawa:</p>
      <div class="news-grid">
        <div class="news-item">
          <h4>Pelaksanaan Program Pelayanan Terpadu Tahun 2026</h4>
          <p>Dipublikasikan oleh: Bagian Protokol dan Komunikasi Pimpinan</p>
          <a href="/berita/pelayanan-terpadu">Baca Artikel Lengkap &rarr;</a>
        </div>
        <div class="news-item">
          <h4>Rapat Evaluasi Kinerja dan Akuntabilitas RPJMD</h4>
          <p>Dipublikasikan oleh: Bappeda Kabupaten Sumbawa</p>
          <a href="/berita/evaluasi-kinerja">Baca Artikel Lengkap &rarr;</a>
        </div>
      </div>
      <p style="margin-top:20px;">Kembali ke <a href="/">Halaman Utama</a>.</p>
    </div>`
  ),

  "/berita/pelayanan-terpadu": renderLayout(
    "Pelaksanaan Program Pelayanan Terpadu Tahun 2026",
    `<div class="card">
      <span class="badge">Berita Daerah</span>
      <h2>Pelaksanaan Program Pelayanan Terpadu Tahun 2026</h2>
      <p><strong>Sumbawa Besar</strong> — Pemerintah Kabupaten Sumbawa terus berinovasi dalam mempermudah akses layanan publik bagi masyarakat di seluruh kecamatan. Program jemput bola dan pelayanan terpadu digital resmi digulirkan pada triwulan pertama tahun 2026.</p>
      <p>Sekretaris Daerah menegaskan bahwa transparansi dan kecepatan pelayanan adalah prioritas utama sesuai prinsip reformasi birokrasi tematik. Dengan integrasi sistem antar dinas, warga tidak perlu lagi mengurus dokumen secara berbelit-belit.</p>
      <p>Informasi selengkapnya mengenai jenis perizinan yang dilayani dapat dibaca pada halaman <a href="/layanan">Katalog Layanan Publik</a> atau kembali ke <a href="/berita">Daftar Berita</a>.</p>
    </div>`
  ),

  "/berita/evaluasi-kinerja": renderLayout(
    "Rapat Evaluasi Kinerja dan Akuntabilitas RPJMD",
    `<div class="card">
      <span class="badge">Pemerintahan</span>
      <h2>Rapat Evaluasi Kinerja dan Akuntabilitas RPJMD</h2>
      <p><strong>Sumbawa Besar</strong> — Badan Perencanaan Pembangunan Daerah (Bappeda) menggelar rapat evaluasi akuntabilitas kinerja instansi pemerintah (AKIP) bersama seluruh kepala organisasi perangkat daerah (OPD) di lingkungan Pemkab Sumbawa.</p>
      <p>Rapat ini bertujuan untuk memastikan bahwa setiap program kerja dan realisasi anggaran berorientasi pada hasil nyata bagi kesejahteraan masyarakat dan penurunan angka stunting serta kemiskinan ekstrem di daerah.</p>
      <p>Tautan terkait: <a href="/opd/bappeda">Halaman Bappeda</a> | <a href="/visi-misi">Target Visi Misi Daerah</a> | <a href="/berita">Kembali ke Berita</a>.</p>
    </div>`
  ),

  "/opd/diskominfotik": renderLayout(
    "Diskominfotiksandi Kabupaten Sumbawa",
    `<div class="card">
      <span class="badge">Organisasi Perangkat Daerah</span>
      <h2>Dinas Komunikasi, Informatika, Statistik dan Persandian</h2>
      <p>Diskominfotiksandi Kabupaten Sumbawa bertugas melaksanakan urusan pemerintahan di bidang komunikasi dan informatika, statistik sektoral, serta persandian dan keamanan informasi.</p>
      <h3>Fokus Pelayanan &amp; Program Unggulan:</h3>
      <ul>
        <li>Pengelolaan Portal Resmi dan Subdomain OPD se-Kabupaten Sumbawa.</li>
        <li>Penyelenggaraan Infrastruktur Jaringan Intra Pemerintah Daerah dan Pusat Data.</li>
        <li>Penguatan Tim Tanggap Insiden Keamanan Siber (CSIRT) untuk monitoring dan pencegahan konten ilegal (judi online, phishing, dan defacement web).</li>
        <li>Pengelolaan Pejabat Pengelola Informasi dan Dokumentasi (PPID) Utama.</li>
      </ul>
      <p>Informasi kontak dinas: Jl. Garuda No. 1, Sumbawa Besar. Kunjungi juga <a href="/layanan">Layanan Publik Terpadu</a> atau <a href="/">Beranda Portal</a>.</p>
    </div>`
  ),

  "/opd/bappeda": renderLayout(
    "Bappeda Kabupaten Sumbawa",
    `<div class="card">
      <span class="badge">Organisasi Perangkat Daerah</span>
      <h2>Badan Perencanaan Pembangunan Daerah (Bappeda)</h2>
      <p>Bappeda Kabupaten Sumbawa merupakan unsur penunjang urusan pemerintahan yang melaksanakan fungsi perencanaan pembangunan, penelitian, dan pengembangan daerah.</p>
      <h3>Tugas dan Fungsi:</h3>
      <ul>
        <li>Penyusunan Rencana Pembangunan Jangka Panjang Daerah (RPJPD).</li>
        <li>Penyusunan Rencana Pembangunan Jangka Menengah Daerah (RPJMD).</li>
        <li>Pengelolaan sistem Satu Data Indonesia (SDI) tingkat kabupaten bekerja sama dengan Diskominfotik dan BPS.</li>
      </ul>
      <p>Pelajari target pembangunan pada <a href="/visi-misi">Visi Misi Sumbawa</a> atau kembali ke <a href="/">Beranda</a>.</p>
    </div>`
  ),

  "/opd/dikes": renderLayout(
    "Dinas Kesehatan Kabupaten Sumbawa",
    `<div class="card">
      <span class="badge">Organisasi Perangkat Daerah</span>
      <h2>Dinas Kesehatan Kabupaten Sumbawa</h2>
      <p>Dinas Kesehatan Kabupaten Sumbawa mengemban amanah meningkatkan derajat kesehatan masyarakat setinggi-tingginya melalui pelayanan preventif, promotif, kuratif, dan rehabilitatif yang merata dan bermutu.</p>
      <h3>Program Prioritas Kesehatan:</h3>
      <ul>
        <li>Akselerasi Pencegahan dan Penurunan Stunting Terintegrasi.</li>
        <li>Peningkatan Fasilitas Puskesmas Rawat Inap di 24 Kecamatan.</li>
        <li>Sistem Rujukan Gawat Darurat Terpadu (PSC 119) Sumbawa.</li>
      </ul>
      <p>Akses rujukan dan konsultasi: <a href="/layanan">Layanan Kesehatan Daerah</a> | <a href="/">Beranda Utama</a>.</p>
    </div>`
  ),

  "/opd/pupr": renderLayout(
    "Dinas PUPR Kabupaten Sumbawa",
    `<div class="card">
      <span class="badge">Organisasi Perangkat Daerah</span>
      <h2>Dinas Pekerjaan Umum dan Penataan Ruang (PUPR)</h2>
      <p>Dinas PUPR Kabupaten Sumbawa bertanggung jawab atas pembangunan dan pemeliharaan infrastruktur jalan, jembatan, sumber daya air, drainase, serta penataan tata ruang wilayah kabupaten.</p>
      <p>Pembangunan infrastruktur difokuskan pada konektivitas antar kecamatan dan sentra-sentra produksi pertanian untuk mendorong pertumbuhan ekonomi daerah yang berkelanjutan.</p>
      <p>Kembali ke <a href="/layanan">Layanan Publik</a> atau <a href="/">Portal Utama</a>.</p>
    </div>`
  ),

  "/kontak": renderLayout(
    "Hubungi Kami",
    `<div class="card">
      <h2>Kontak Resmi Pemerintah Kabupaten Sumbawa</h2>
      <p>Untuk korespondensi resmi, aduan masyarakat, atau koordinasi penelitian:</p>
      <ul>
        <li><strong>Alamat Kantor:</strong> Jl. Garuda No. 1, Sumbawa Besar, Nusa Tenggara Barat 84311</li>
        <li><strong>Telepon:</strong> (0371) 21632</li>
        <li><strong>Email Resmi:</strong> pemkab@sumbawakab.go.id</li>
        <li><strong>Pengelola Teknis Portal:</strong> Dinas Komunikasi, Informatika, Statistik dan Persandian (DKISS)</li>
      </ul>
      <p>Kunjungi kembali <a href="/">Beranda Portal</a> atau <a href="/layanan">Katalog Layanan Publik</a>.</p>
    </div>`
  ),

  "/robots.txt": `User-agent: *
Allow: /
Disallow: /admin
Disallow: /private
Crawl-delay: 1
Sitemap: http://127.0.0.1:8080/sitemap.xml
`,

  "/sitemap.xml": `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>http://127.0.0.1:8080/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>
  <url><loc>http://127.0.0.1:8080/profil</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:8080/visi-misi</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:8080/layanan</loc><changefreq>weekly</changefreq><priority>0.9</priority></url>
  <url><loc>http://127.0.0.1:8080/berita</loc><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>http://127.0.0.1:8080/opd/diskominfotik</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:8080/opd/bappeda</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:8080/opd/dikes</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:8080/opd/pupr</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:8080/kontak</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>
</urlset>
`,

  "/direktori": renderLayout(
    `Direktori ${OPD_SITES.length} Situs OPD Mirror`,
    `<div class="card">
      <span class="badge">${OPD_SITES.length} Situs OPD Terdaftar</span>
      <h2>Direktori Mirror ${OPD_SITES.length} Situs Web OPD Kabupaten Sumbawa</h2>
      <p>Daftar lengkap ${OPD_SITES.length} situs web Perangkat Daerah resmi Pemerintah Kabupaten Sumbawa (berdasarkan direktori <code>web-pd.sumbawakab.go.id/daftar-opd</code>) pada lingkungan Local Mirror Server:</p>
      <div class="news-grid">
        ${OPD_SITES.map(
          (opd) => `<div class="news-item">
          <h4>${opd.index}. ${opd.name}</h4>
          <p>Domain resmi: <code>${opd.liveUrl}</code></p>
          <p>${opd.summary}</p>
          <a href="${opd.mirrorUrl}" target="_blank">Buka Mirror (${opd.mirrorUrl}) &rarr;</a>
        </div>`
        ).join("\n        ")}
      </div>
    </div>`
  ),
};

function renderOpdLayout(opd, pageTitle, content) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${pageTitle} - ${opd.name} Kabupaten Sumbawa</title>
  <meta name="description" content="Portal Resmi ${opd.name} Pemerintah Kabupaten Sumbawa (${opd.liveUrl})">
  <meta name="author" content="${opd.name} Kabupaten Sumbawa">
  <style>${CSS_STYLE}</style>
</head>
<body>
  <header>
    <div class="top-info">
      Pemerintah Kabupaten Sumbawa - Sabalong Samalewa | Domain Resmi: ${opd.liveUrl}
    </div>
    <div class="brand">
      <div>
        <h1>${opd.name}</h1>
        <p>Portal Resmi Informasi Publik ${opd.name} Kabupaten Sumbawa</p>
      </div>
      <div class="badge">Mirror Riset Port ${opd.port}</div>
    </div>
  </header>

  <nav>
    <a href="/">Beranda</a>
    <a href="/profil">Profil OPD</a>
    <a href="/layanan">Layanan Publik</a>
    <a href="/berita">Berita Terkini</a>
    <a href="/kontak">Kontak Resmi</a>
  </nav>

  <main class="container">
    ${content}
  </main>

  <footer>
    <p>&copy; 2026 ${opd.name} - Pemerintah Kabupaten Sumbawa. Hak Cipta Dilindungi Undang-Undang.</p>
    <p>Pengelola Infrastruktur: Dinas Komunikasi, Informatika, Statistik dan Persandian (DKISS) Kab. Sumbawa.</p>
  </footer>
</body>
</html>`;
}

function buildOpdSitePages(opd) {
  const servicesList = opd.services
    .map((svc) => `<li><strong>${svc}:</strong> Pelayanan terpadu sesuai standar operasional prosedur (SOP) resmi ${opd.name} Kabupaten Sumbawa.</li>`)
    .join("\n        ");

  return {
    "/": renderOpdLayout(
      opd,
      "Beranda Utama",
      `<div class="card">
      <span class="badge">Portal Resmi OPD #${opd.index}</span>
      <h2>Selamat Datang di Portal ${opd.name}</h2>
      <p>${opd.summary}</p>
      <p>Situs web resmi <strong>${opd.liveUrl}</strong> menyediakan layanan publik, pengumuman kedinasan, transparansi program kerja, serta kanal pengaduan masyarakat Kabupaten Sumbawa.</p>
    </div>
    <div class="card">
      <h3>Rilis Berita Utama</h3>
      <div class="news-item">
        <h4>${opd.newsTitle}</h4>
        <p>${opd.newsBody}</p>
        <a href="/berita">Baca Selengkapnya &rarr;</a>
      </div>
    </div>`
    ),

    "/profil": renderOpdLayout(
      opd,
      "Profil Instansi",
      `<div class="card">
      <h2>Profil dan Tugas Pokok ${opd.name}</h2>
      <p>${opd.summary}</p>
      <h3>Kedudukan dan Tata Kerja</h3>
      <p>${opd.name} merupakan unsur pelaksana pemerintah daerah Kabupaten Sumbawa yang bertanggung jawab langsung kepada Bupati Sumbawa melalui Sekretaris Daerah.</p>
      <p>Lihat daftar lengkap <a href="/layanan">Layanan Publik</a> atau kembali ke <a href="/">Beranda ${opd.name}</a>.</p>
    </div>`
    ),

    "/layanan": renderOpdLayout(
      opd,
      "Katalog Layanan Publik",
      `<div class="card">
      <h2>Layanan Publik ${opd.name}</h2>
      <p>Daftar layanan utama yang diselenggarakan oleh ${opd.name} Pemerintah Kabupaten Sumbawa:</p>
      <ul>
        ${servicesList}
      </ul>
      <p>Untuk konsultasi dan pengaduan resmi, silakan akses halaman <a href="/kontak">Kontak Resmi</a> atau kembali ke <a href="/">Beranda</a>.</p>
    </div>`
    ),

    "/berita": renderOpdLayout(
      opd,
      "Berita dan Kegiatan",
      `<div class="card">
      <h2>Berita dan Siaran Pers ${opd.name}</h2>
      <div class="news-item">
        <span class="badge">Publikasi 2026</span>
        <h4>${opd.newsTitle}</h4>
        <p>${opd.newsBody}</p>
        <p>Kegiatan ini merupakan bagian dari komitmen peningkatan tata kelola pemerintahan berbasis elektronik (SPBE) dan transparansi informasi publik di lingkungan Pemerintah Kabupaten Sumbawa.</p>
      </div>
      <p style="margin-top:20px;">Baca juga <a href="/profil">Profil Instansi</a> atau <a href="/">Kembali ke Beranda</a>.</p>
    </div>`
    ),

    "/kontak": renderOpdLayout(
      opd,
      "Kontak Resmi",
      `<div class="card">
      <h2>Kontak Resmi ${opd.name} Kabupaten Sumbawa</h2>
      <ul>
        <li><strong>Nama Instansi:</strong> ${opd.name} Kabupaten Sumbawa</li>
        <li><strong>Domain Resmi:</strong> ${opd.liveUrl}</li>
        <li><strong>Alamat Wilayah:</strong> Kompleks Pusat Pemerintahan Kabupaten Sumbawa, Sumbawa Besar, NTB 84311</li>
        <li><strong>Surel Resmi:</strong> ${opd.slug}@sumbawakab.go.id</li>
      </ul>
      <p>Kembali ke <a href="/">Beranda Utama</a> atau lihat <a href="/layanan">Layanan Publik</a>.</p>
    </div>`
    ),

    "/robots.txt": `User-agent: *
Allow: /
Disallow: /admin
Disallow: /private
Sitemap: http://127.0.0.1:${opd.port}/sitemap.xml
`,

    "/sitemap.xml": `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>http://127.0.0.1:${opd.port}/</loc><priority>1.0</priority></url>
  <url><loc>http://127.0.0.1:${opd.port}/profil</loc><priority>0.8</priority></url>
  <url><loc>http://127.0.0.1:${opd.port}/layanan</loc><priority>0.9</priority></url>
  <url><loc>http://127.0.0.1:${opd.port}/berita</loc><priority>0.9</priority></url>
  <url><loc>http://127.0.0.1:${opd.port}/kontak</loc><priority>0.6</priority></url>
</urlset>
`,
  };
}

module.exports = { PAGES, buildOpdSitePages };
