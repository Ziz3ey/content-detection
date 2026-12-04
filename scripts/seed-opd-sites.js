const {
  createDataAccess,
  resolveDatabasePath,
} = require("../packages/data-access/src/index");

const OPD_SITES = [
  { name: "Sekretariat Daerah", url: "https://setda.sumbawakab.go.id" },
  { name: "Diskominfotiksandi", url: "https://diskominfotik.sumbawakab.go.id" },
  { name: "Bappeda", url: "https://bappeda.sumbawakab.go.id" },
  { name: "Dinas Kesehatan", url: "https://dikes.sumbawakab.go.id" },
  { name: "Dinas Pendidikan dan Kebudayaan", url: "https://dikbud.sumbawakab.go.id" },
  { name: "Dinas Sosial", url: "https://dinsos.sumbawakab.go.id" },
  { name: "Dinas PUPR", url: "https://pupr.sumbawakab.go.id" },
  { name: "Dinas Perumahan Rakyat & Kawasan Permukiman", url: "https://dprkp.sumbawakab.go.id" },
  { name: "Dinas Perhubungan", url: "https://dishub.sumbawakab.go.id" },
  { name: "Dinas Lingkungan Hidup", url: "https://dlh.sumbawakab.go.id" },
  { name: "Dinas Kependudukan & Pencatatan Sipil", url: "https://disdukcapil.sumbawakab.go.id" },
  { name: "Dinas PMD (Pemberdayaan Masyarakat & Desa)", url: "https://dpmd.sumbawakab.go.id" },
  { name: "Dinas P2KBP3A (Keluarga Berencana & Anak)", url: "https://dp2kbp3a.sumbawakab.go.id" },
  { name: "Dinas Ketahanan Pangan", url: "https://dkp.sumbawakab.go.id" },
  { name: "Dinas Pertanian", url: "https://pertanian.sumbawakab.go.id" },
  { name: "Dinas Kelautan dan Perikanan", url: "https://dkp2.sumbawakab.go.id" },
  { name: "Dinas Tenaga Kerja & Transmigrasi", url: "https://disnakertrans.sumbawakab.go.id" },
  { name: "Dinas Koperasi, UKM, Perindag", url: "https://diskoperindag.sumbawakab.go.id" },
  { name: "Dinas Penanaman Modal & PTSP", url: "https://dpmptsp.sumbawakab.go.id" },
  { name: "Dinas Pemuda, Olahraga & Pariwisata", url: "https://dispopar.sumbawakab.go.id" },
  { name: "Dinas Perpustakaan & Kearsipan", url: "https://disperpusip.sumbawakab.go.id" },
  { name: "Badan Kepegawaian & Pengembangan SDM", url: "https://bkpsdm.sumbawakab.go.id" },
  { name: "Badan Pengelolaan Keuangan & Aset Daerah", url: "https://bpkad.sumbawakab.go.id" },
  { name: "Badan Pendapatan Daerah", url: "https://bapenda.sumbawakab.go.id" },
  { name: "Badan Penanggulangan Bencana Daerah (BPBD)", url: "https://bpbd.sumbawakab.go.id" },
  { name: "Kesatuan Bangsa dan Politik (Kesbangpol)", url: "https://kesbangpol.sumbawakab.go.id" },
  { name: "Satuan Polisi Pamong Praja (Satpol PP)", url: "https://satpolpp.sumbawakab.go.id" },
  { name: "Inspektorat Daerah", url: "https://inspektorat.sumbawakab.go.id" },
  { name: "Sekretariat DPRD", url: "https://setwan.sumbawakab.go.id" },
  { name: "RSUD Sumbawa", url: "https://rsud.sumbawakab.go.id" },
  { name: "Kecamatan Sumbawa", url: "https://kecsumbawa.sumbawakab.go.id" },
  { name: "UKPBJ (Pengadaan Barang/Jasa)", url: "https://ukpbj.sumbawakab.go.id" },
];

function seedOpdSites() {
  const dbPath = resolveDatabasePath();
  const da = createDataAccess(dbPath);
  try {
    const existing = da.sites.findAll();
    let deletedCount = 0;
    for (const site of existing) {
      if (da.sites.deleteById(site.id)) {
        deletedCount += 1;
      }
    }

    const baseTimeMs = Date.now();
    const recordsToCreate = OPD_SITES.map((site, index) => {
      // Stagger timestamps by 10ms in reverse order so findAll() (DESC) keeps list order 1..32
      const ts = new Date(baseTimeMs - index * 10).toISOString();
      return {
        name: site.name,
        url: site.url,
        status: "active",
        maxDepth: 1,
        maxPages: 20,
        baselineHtml: null,
        createdAt: ts,
        updatedAt: ts,
      };
    });

    const created = da.sites.createMany(recordsToCreate);
    const finalList = da.sites.findAll();
    console.log(`Database: ${dbPath}`);
    console.log(`Deleted previous sites: ${deletedCount}`);
    console.log(`Inserted OPD sites: ${created.length}`);
    console.log(`Total sites in DB now: ${finalList.length}`);
    return { dbPath, deletedCount, insertedCount: created.length, sites: finalList };
  } finally {
    da.close();
  }
}

if (require.main === module) {
  seedOpdSites();
}

module.exports = { OPD_SITES, seedOpdSites };
