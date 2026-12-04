/**
 * scripts/manage-test-sites.js
 * 
 * Pengelola daftar situs uji coba pada database SQLite (data/scans.sqlite).
 * Digunakan untuk menambahkan 50 objek uji coba (25 situs publik resmi non-WAF + 25 halaman uji lokal)
 * ke dalam daftar sistem Manajemen Situs (#/situs) agar dosen pembimbing/penguji dapat melihatnya,
 * serta menyediakan fungsi rollback/remove instan untuk mengembalikan sistem hanya ke 32 situs OPD Sumbawa.
 *
 * Penggunaan:
 *   node scripts/manage-test-sites.js --add          (tambahkan semua 50 objek uji -> total 82 situs)
 *   node scripts/manage-test-sites.js --add-public   (hanya tambahkan 25 situs publik resmi -> total 57 situs)
 *   node scripts/manage-test-sites.js --remove       (hapus situs uji coba, kembalikan ke 32 situs OPD)
 *   node scripts/manage-test-sites.js --status       (tampilkan status jumlah dan daftar situs saat ini)
 */

const { createDataAccess, resolveDatabasePath } = require("../packages/data-access/src/index");
const { OPD_SITES } = require("./seed-opd-sites");

// 25 Situs Web Publik Resmi Non-WAF (Sumbawa & NTB) - Tabel 4. 3
const PUBLIC_TEST_SITES = [
  { name: "KPU Kabupaten Sumbawa", url: "https://kab-sumbawa.kpu.go.id/", tag: "publik-nonwaf" },
  { name: "PN Sumbawa Besar (SIPP)", url: "https://sipp.pn-sumbawabesar.go.id/", tag: "publik-nonwaf" },
  { name: "KPP Pratama Sumbawa Besar", url: "https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar", tag: "publik-nonwaf" },
  { name: "Universitas Teknologi Sumbawa", url: "https://uts.ac.id/", tag: "publik-nonwaf" },
  { name: "Universitas Mataram", url: "https://unram.ac.id/", tag: "publik-nonwaf" },
  { name: "KPU Provinsi NTB", url: "https://ntb.kpu.go.id/", tag: "publik-nonwaf" },
  { name: "KPU Kab. Sumbawa Barat", url: "https://kab-sumbawabarat.kpu.go.id/", tag: "publik-nonwaf" },
  { name: "Bappeda Kota Mataram", url: "https://bappeda.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "BKPSDM Kota Mataram", url: "https://bkpsdm.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "Inspektorat Kota Mataram", url: "https://inspektorat.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "PPID Kota Mataram", url: "https://ppid.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "DLH Kota Mataram", url: "https://dlh.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "Dinas PUPR Kota Mataram", url: "https://pupr.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "Dishub Kota Mataram", url: "https://dishub.mataramkota.go.id/", tag: "publik-nonwaf" },
  { name: "Pemkab Bima", url: "https://bimakab.go.id/", tag: "publik-nonwaf" },
  { name: "Bappeda Kabupaten Bima", url: "https://bappeda.bimakab.go.id/", tag: "publik-nonwaf" },
  { name: "Dikes Kabupaten Bima", url: "https://dikes.bimakab.go.id/", tag: "publik-nonwaf" },
  { name: "BPBD Kabupaten Bima", url: "https://bpbd.bimakab.go.id/", tag: "publik-nonwaf" },
  { name: "Pemkot Bima", url: "https://www.bimakota.go.id/", tag: "publik-nonwaf" },
  { name: "Pemkab Dompu", url: "https://dompukab.go.id/", tag: "publik-nonwaf" },
  { name: "Diskominfo Kabupaten Dompu", url: "https://diskominfo.dompukab.go.id/", tag: "publik-nonwaf" },
  { name: "Bappeda Kabupaten Dompu", url: "https://bappeda.dompukab.go.id/", tag: "publik-nonwaf" },
  { name: "Inspektorat Kabupaten Dompu", url: "https://inspektorat.dompukab.go.id/", tag: "publik-nonwaf" },
  { name: "BPBD Kabupaten Dompu", url: "https://bpbd.dompukab.go.id/", tag: "publik-nonwaf" },
  { name: "Pemkab Lombok Utara", url: "https://lombokutarakab.go.id/", tag: "publik-nonwaf" },
];

// 25 Halaman Uji Lokal Berindikasi Konten Negatif - Tabel 4. 4
const LOCAL_POSITIVE_SAMPLES = [
  // 9 Judi Online
  { name: "Sampel Uji: Slot Gacor (Judi)", url: "http://127.0.0.1:8080/positive-judi-01.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Taruhan Bola (Judi)", url: "http://127.0.0.1:8080/positive-judi-02.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Situs Judi Ilegal (Judi)", url: "http://127.0.0.1:8080/positive-judi-03.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Togel Online (Judi)", url: "http://127.0.0.1:8080/positive-judi-04.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Kasino Online (Judi)", url: "http://127.0.0.1:8080/positive-judi-05.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Poker Online (Judi)", url: "http://127.0.0.1:8080/positive-judi-06.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Bandar Judi (Judi)", url: "http://127.0.0.1:8080/positive-judi-07.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Slot Online (Judi)", url: "http://127.0.0.1:8080/positive-judi-08.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Judi Online (Judi)", url: "http://127.0.0.1:8080/positive-judi-09.html", tag: "sampel-positif" },

  // 8 Penipuan / Phishing
  { name: "Sampel Uji: Undian Berhadiah (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-01.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Klaim Hadiah (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-02.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Bagi-Bagi Hadiah (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-03.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Bantuan Dana Palsu (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-04.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Pinjol Ilegal (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-05.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Pinjaman Ilegal (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-06.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Hadiah Gratis (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-07.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Pengaduan Penipuan (Penipuan)", url: "http://127.0.0.1:8080/positive-phishing-08.html", tag: "sampel-positif" },

  // 8 Pornografi Teks
  { name: "Sampel Uji: UU Pornografi (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-01.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Video Porno (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-02.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Situs Porno (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-03.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Sensor Film Dewasa (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-04.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Cerita Dewasa (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-05.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Iklan Prostitusi (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-06.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Konten Dewasa (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-07.html", tag: "sampel-positif" },
  { name: "Sampel Uji: Literasi Digital (Pornografi)", url: "http://127.0.0.1:8080/positive-pornografi-08.html", tag: "sampel-positif" },
];

function normalizeTrailingSlash(u) {
  try {
    return new URL(u).href;
  } catch {
    return u;
  }
}

function getOpdUrlsSet() {
  const set = new Set();
  for (const s of OPD_SITES) {
    set.add(normalizeTrailingSlash(s.url));
  }
  return set;
}

function getTestUrlsSet(includeLocal = true) {
  const set = new Set();
  for (const s of PUBLIC_TEST_SITES) {
    set.add(normalizeTrailingSlash(s.url));
  }
  if (includeLocal) {
    for (const s of LOCAL_POSITIVE_SAMPLES) {
      set.add(normalizeTrailingSlash(s.url));
    }
  }
  return set;
}

function checkStatus() {
  const dbPath = resolveDatabasePath();
  const da = createDataAccess(dbPath);
  try {
    const all = da.sites.findAll();
    const opdSet = getOpdUrlsSet();
    const publicSet = new Set(PUBLIC_TEST_SITES.map((s) => normalizeTrailingSlash(s.url)));
    const localSet = new Set(LOCAL_POSITIVE_SAMPLES.map((s) => normalizeTrailingSlash(s.url)));

    let opdCount = 0;
    let publicCount = 0;
    let localCount = 0;
    let otherCount = 0;

    for (const site of all) {
      const norm = normalizeTrailingSlash(site.url);
      if (opdSet.has(norm)) {
        opdCount += 1;
      } else if (publicSet.has(norm)) {
        publicCount += 1;
      } else if (localSet.has(norm)) {
        localCount += 1;
      } else {
        otherCount += 1;
      }
    }

    console.log("==================================================");
    console.log("STATUS DAFTAR SITUS SISTEM (#/situs)");
    console.log("==================================================");
    console.log(`Database: ${dbPath}`);
    console.log(`Total Situs Terdaftar     : ${all.length}`);
    console.log(`  - Situs OPD Sumbawa     : ${opdCount} (Target default: 32)`);
    console.log(`  - Situs Publik Non-WAF  : ${publicCount} (Objek uji Tabel 4. 3: 25)`);
    console.log(`  - Sampel Uji Positif    : ${localCount} (Objek uji Tabel 4. 4: 25)`);
    if (otherCount > 0) {
      console.log(`  - Situs Lainnya         : ${otherCount}`);
    }
    console.log("==================================================");
    return { total: all.length, opdCount, publicCount, localCount, otherCount };
  } finally {
    da.close();
  }
}

function addSites(includeLocal = true) {
  const dbPath = resolveDatabasePath();
  const da = createDataAccess(dbPath);
  try {
    const existing = da.sites.findAll();
    const existingUrls = new Set(existing.map((s) => normalizeTrailingSlash(s.url)));

    const toAdd = [];
    for (const s of PUBLIC_TEST_SITES) {
      if (!existingUrls.has(normalizeTrailingSlash(s.url))) {
        toAdd.push({
          name: s.name,
          url: s.url,
          status: "active",
          maxDepth: 1,
          maxPages: 20,
          baselineHtml: null,
        });
      }
    }

    if (includeLocal) {
      for (const s of LOCAL_POSITIVE_SAMPLES) {
        if (!existingUrls.has(normalizeTrailingSlash(s.url))) {
          toAdd.push({
            name: s.name,
            url: s.url,
            status: "active",
            maxDepth: 0,
            maxPages: 1,
            baselineHtml: null,
          });
        }
      }
    }

    if (toAdd.length === 0) {
      console.log("Seluruh situs uji coba sudah terdaftar di database.");
    } else {
      const created = da.sites.createMany(toAdd);
      console.log(`Berhasil menambahkan ${created.length} situs uji coba ke database.`);
    }

    return checkStatus();
  } finally {
    da.close();
  }
}

function removeTestSites() {
  const dbPath = resolveDatabasePath();
  const da = createDataAccess(dbPath);
  try {
    const all = da.sites.findAll();
    const testUrls = getTestUrlsSet(true);

    let deletedCount = 0;
    for (const site of all) {
      if (testUrls.has(normalizeTrailingSlash(site.url))) {
        if (da.sites.deleteById(site.id)) {
          deletedCount += 1;
        }
      }
    }

    console.log(`Berhasil menghapus ${deletedCount} situs uji coba dari database.`);
    console.log("Situs resmi OPD Kabupaten Sumbawa tetap aman dan tersimpan utuh.");
    return checkStatus();
  } finally {
    da.close();
  }
}

// CLI handler
const arg = process.argv[2] || "--status";

if (arg === "--add") {
  addSites(true);
} else if (arg === "--add-public") {
  addSites(false);
} else if (arg === "--remove") {
  removeTestSites();
} else if (arg === "--status") {
  checkStatus();
} else {
  console.log(`Argumen '${arg}' tidak dikenal. Pilihan: --add, --add-public, --remove, --status`);
}

module.exports = {
  PUBLIC_TEST_SITES,
  LOCAL_POSITIVE_SAMPLES,
  checkStatus,
  addSites,
  removeTestSites,
};
