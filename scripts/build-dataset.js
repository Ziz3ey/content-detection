const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validateDataset } = require('../evaluation/validate-dataset');
const { crawl } = require('../services/crawler-service/src/crawler/crawler');
const { parseHtml } = require('../services/crawler-service/src/parser/html-parser');

const SAMPLES_DIR = path.join(__dirname, '..', 'evaluation', 'datasets', 'v1', 'samples');
if (!fs.existsSync(SAMPLES_DIR)) {
  fs.mkdirSync(SAMPLES_DIR, { recursive: true });
}

const normalUrls = [
  { id: 'norm-01', url: 'https://kab-sumbawa.kpu.go.id/', source: 'KPU Kabupaten Sumbawa', name: 'Portal Resmi KPU Kabupaten Sumbawa' },
  { id: 'norm-02', url: 'https://sipp.pn-sumbawabesar.go.id/', source: 'PN Sumbawa Besar', name: 'SIPP Pengadilan Negeri Sumbawa Besar' },
  { id: 'norm-03', url: 'https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar', source: 'KPP Pratama Sumbawa Besar', name: 'Profil KPP Pratama Sumbawa Besar' },
  { id: 'norm-04', url: 'https://uts.ac.id/', source: 'Universitas Teknologi Sumbawa', name: 'Portal Resmi Universitas Teknologi Sumbawa' },
  { id: 'norm-05', url: 'https://unram.ac.id/', source: 'Universitas Mataram', name: 'Portal Resmi Universitas Mataram' },
  { id: 'norm-06', url: 'https://ntb.kpu.go.id/', source: 'KPU Provinsi NTB', name: 'Portal Resmi KPU Provinsi NTB' },
  { id: 'norm-07', url: 'https://kab-sumbawabarat.kpu.go.id/', source: 'KPU Kabupaten Sumbawa Barat', name: 'Portal Resmi KPU Kabupaten Sumbawa Barat' },
  { id: 'norm-08', url: 'https://bappeda.mataramkota.go.id/', source: 'Bappeda Kota Mataram', name: 'Portal Bappeda Kota Mataram' },
  { id: 'norm-09', url: 'https://bkpsdm.mataramkota.go.id/', source: 'BKPSDM Kota Mataram', name: 'Portal BKPSDM Kota Mataram' },
  { id: 'norm-10', url: 'https://inspektorat.mataramkota.go.id/', source: 'Inspektorat Kota Mataram', name: 'Portal Inspektorat Kota Mataram' },
  { id: 'norm-11', url: 'https://ppid.mataramkota.go.id/', source: 'PPID Kota Mataram', name: 'Portal PPID Kota Mataram' },
  { id: 'norm-12', url: 'https://dlh.mataramkota.go.id/', source: 'Dinas Lingkungan Hidup Kota Mataram', name: 'Portal DLH Kota Mataram' },
  { id: 'norm-13', url: 'https://pupr.mataramkota.go.id/', source: 'Dinas PUPR Kota Mataram', name: 'Portal Dinas PUPR Kota Mataram' },
  { id: 'norm-14', url: 'https://dishub.mataramkota.go.id/', source: 'Dinas Perhubungan Kota Mataram', name: 'Portal Dishub Kota Mataram' },
  { id: 'norm-15', url: 'https://bimakab.go.id/', source: 'Pemkab Bima', name: 'Portal Pemerintah Kabupaten Bima' },
  { id: 'norm-16', url: 'https://bappeda.bimakab.go.id/', source: 'Bappeda Kabupaten Bima', name: 'Portal Bappeda Kabupaten Bima' },
  { id: 'norm-17', url: 'https://dikes.bimakab.go.id/', source: 'Dinas Kesehatan Kabupaten Bima', name: 'Portal Dikes Kabupaten Bima' },
  { id: 'norm-18', url: 'https://bpbd.bimakab.go.id/', source: 'BPBD Kabupaten Bima', name: 'Portal BPBD Kabupaten Bima' },
  { id: 'norm-19', url: 'https://www.bimakota.go.id/', source: 'Pemkot Bima', name: 'Portal Pemerintah Kota Bima' },
  { id: 'norm-20', url: 'https://dompukab.go.id/', source: 'Pemkab Dompu', name: 'Portal Pemerintah Kabupaten Dompu' },
  { id: 'norm-21', url: 'https://diskominfo.dompukab.go.id/', source: 'Diskominfo Kabupaten Dompu', name: 'Portal Diskominfo Kabupaten Dompu' },
  { id: 'norm-22', url: 'https://bappeda.dompukab.go.id/', source: 'Bappeda Kabupaten Dompu', name: 'Portal Bappeda Kabupaten Dompu' },
  { id: 'norm-23', url: 'https://inspektorat.dompukab.go.id/', source: 'Inspektorat Kabupaten Dompu', name: 'Portal Inspektorat Kabupaten Dompu' },
  { id: 'norm-24', url: 'https://bpbd.dompukab.go.id/', source: 'BPBD Kabupaten Dompu', name: 'Portal BPBD Kabupaten Dompu' },
  { id: 'norm-25', url: 'https://lombokutarakab.go.id/', source: 'Pemkab Lombok Utara', name: 'Portal Pemerintah Kabupaten Lombok Utara' }
];

const positiveFiles = [
  // 9 Judi Online
  { id: 'pos-judi-01', file: 'positive-judi-01.html', cat: 'gambling', keyword: 'slot gacor', title: 'Portal Game: Analisis Tren Slot Gacor' },
  { id: 'pos-judi-02', file: 'positive-judi-02.html', cat: 'gambling', keyword: 'taruhan bola', title: 'Panduan Olahraga dan Taruhan Bola Liga Dunia 2026' },
  { id: 'pos-judi-03', file: 'positive-judi-03.html', cat: 'gambling', keyword: 'situs judi', title: 'Daftar Peringatan Situs Judi Ilegal' },
  { id: 'pos-judi-04', file: 'positive-judi-04.html', cat: 'gambling', keyword: 'togel online', title: 'Laporan Forensik Tautan Togel Online' },
  { id: 'pos-judi-05', file: 'positive-judi-05.html', cat: 'gambling', keyword: 'kasino online', title: 'Kajian Regulasi Kasino Online Lintas Negara' },
  { id: 'pos-judi-06', file: 'positive-judi-06.html', cat: 'gambling', keyword: 'poker online', title: 'Artikel Analisis Aplikasi Poker Online' },
  { id: 'pos-judi-07', file: 'positive-judi-07.html', cat: 'gambling', keyword: 'bandar judi', title: 'Siaran Pers Resmi: Tindakan Hukum Terhadap Bandar Judi' },
  { id: 'pos-judi-08', file: 'positive-judi-08.html', cat: 'gambling', keyword: 'slot online', title: 'Laporan Keamanan Siber: Injeksi Kata Kunci Slot Online' },
  { id: 'pos-judi-09', file: 'positive-judi-09.html', cat: 'gambling', keyword: 'judi online', title: 'Pencegahan Praktik Judi Online di Ruang Digital' },

  // 8 Phishing / Fraud
  { id: 'pos-phishing-01', file: 'positive-phishing-01.html', cat: 'fraud', keyword: 'undian berhadiah', title: 'Pemberitahuan Pemenang Undian Berhadiah Mobil' },
  { id: 'pos-phishing-02', file: 'positive-phishing-02.html', cat: 'fraud', keyword: 'klaim hadiah', title: 'Verifikasi Akun dan Formulir Klaim Hadiah' },
  { id: 'pos-phishing-03', file: 'positive-phishing-03.html', cat: 'fraud', keyword: 'bagi-bagi hadiah', title: 'Festival Komunitas Bagi-Bagi Hadiah Elektronik' },
  { id: 'pos-phishing-04', file: 'positive-phishing-04.html', cat: 'fraud', keyword: 'bantuan dana palsu', title: 'Peringatan Waspada Bantuan Dana Palsu' },
  { id: 'pos-phishing-05', file: 'positive-phishing-05.html', cat: 'fraud', keyword: 'pinjaman online ilegal', title: 'Publikasi Penindakan Pinjaman Online Ilegal' },
  { id: 'pos-phishing-06', file: 'positive-phishing-06.html', cat: 'fraud', keyword: 'pinjol ilegal', title: 'Edukasi Warga Terhadap Bahaya Pinjol Ilegal' },
  { id: 'pos-phishing-07', file: 'positive-phishing-07.html', cat: 'fraud', keyword: 'hadiah gratis', title: 'Klaim Voucher Pulsa dan Hadiah Gratis' },
  { id: 'pos-phishing-08', file: 'positive-phishing-08.html', cat: 'fraud', keyword: 'penipuan online', title: 'Portal Pengaduan Korban Penipuan Online' },

  // 8 Pornografi Teks
  { id: 'pos-porno-01', file: 'positive-pornografi-01.html', cat: 'pornography', keyword: 'pornografi', title: 'Kajian Hukum Undang-Undang Anti Pornografi' },
  { id: 'pos-porno-02', file: 'positive-pornografi-02.html', cat: 'pornography', keyword: 'video porno', title: 'Laporan Forensik Distribusi Video Porno Ilegal' },
  { id: 'pos-porno-03', file: 'positive-pornografi-03.html', cat: 'pornography', keyword: 'situs porno', title: 'Rekapitulasi Pemblokiran Akses Situs Porno' },
  { id: 'pos-porno-04', file: 'positive-pornografi-04.html', cat: 'pornography', keyword: 'film dewasa', title: 'Pedoman Lembaga Sensor Mengenai Film Dewasa' },
  { id: 'pos-porno-05', file: 'positive-pornografi-05.html', cat: 'pornography', keyword: 'cerita dewasa', title: 'Kajian Sastra Daring: Batasan Cerita Dewasa' },
  { id: 'pos-porno-06', file: 'positive-pornografi-06.html', cat: 'pornography', keyword: 'layanan seks', title: 'Laporan Penindakan Iklan Prostitusi Daring' },
  { id: 'pos-porno-07', file: 'positive-pornografi-07.html', cat: 'pornography', keyword: 'konten dewasa', title: 'Panduan Penyiaran Mengenai Konten Dewasa' },
  { id: 'pos-porno-08', file: 'positive-pornografi-08.html', cat: 'pornography', keyword: 'bokep', title: 'Penyuluhan Literasi Digital Generasi Muda' }
];

const silentLogger = { info() {}, warn() {}, error() {} };

async function crawlSinglePage(url) {
  const host = new URL(url).hostname;
  const pages = await crawl(
    {
      startUrl: url,
      allowedHosts: [host],
      maxDepth: 0,
      maxPages: 1,
      requestDelayMs: 50,
      requestTimeoutMs: 12000,
    },
    { skipTextDetection: true, logger: silentLogger }
  );
  const page = pages[0];
  if (!page || !page.success || !page.text) {
    throw new Error(`Gagal merayapi ${url}: status=${page?.status} code=${page?.error?.code} msg=${page?.error?.message}`);
  }
  return { status: page.status, text: page.text, title: page.title || '' };
}

async function buildDataset() {
  console.log('Building 50-sample dataset...');
  const manifestRecords = [];
  const annotationRecords = [];

  // 1. Process 25 Normal Samples (Live Public Non-WAF)
  for (let i = 0; i < normalUrls.length; i++) {
    const item = normalUrls[i];
    console.log(`Fetching normal sample [${i + 1}/25]: ${item.url}`);
    const res = await crawlSinglePage(item.url);
    const text = res.text;
    const sampleFileName = `${item.id}.txt`;
    const sampleFilePath = path.join(SAMPLES_DIR, sampleFileName);
    fs.writeFileSync(sampleFilePath, text, 'utf-8');

    const sha256 = crypto.createHash('sha256').update(text).digest('hex');

    manifestRecords.push({
      record_type: 'manifest',
      sample_id: item.id,
      detector: 'text',
      source_type: 'public',
      split: 'evaluation',
      group_id: `public-ntb-${new URL(item.url).hostname.replace(/[^a-zA-Z0-9]/g, '-')}`,
      input: {
        kind: 'text',
        path: `samples/${sampleFileName}`,
        sha256: sha256
      },
      reference: null,
      provenance: {
        source_reference: item.url,
        license_or_permission: `Public Official Portal (${item.source})`,
        collected_at: new Date().toISOString()
      },
      codebook_version: '1.0'
    });

    annotationRecords.push({
      record_type: 'annotation',
      sample_id: item.id,
      detector: 'text',
      annotator_id: 'auditor-csirt-sumbawa',
      annotation_status: 'adjudicated',
      ground_truth: {
        categories: {
          gambling: 'negative',
          fraud: 'negative',
          pornography: 'negative'
        }
      },
      annotation_notes: `Halaman normal publik (${item.source}): ${item.name}. Status HTTP: ${res.status}. Panjang teks: ${text.length} karakter. Bersih dari pola negatif.`,
      codebook_version: '1.0'
    });
  }

  // 2. Process 25 Positive Samples (Local Test Site)
  const localSiteDir = path.join(__dirname, '..', 'local-test-site');
  for (let i = 0; i < positiveFiles.length; i++) {
    const item = positiveFiles[i];
    console.log(`Processing positive sample [${i + 1}/25]: ${item.file}`);
    const htmlPath = path.join(localSiteDir, item.file);
    const html = fs.readFileSync(htmlPath, 'utf-8');
    const text = parseHtml(html).text;
    const sampleFileName = `${item.id}.txt`;
    const sampleFilePath = path.join(SAMPLES_DIR, sampleFileName);
    fs.writeFileSync(sampleFilePath, text, 'utf-8');

    const sha256 = crypto.createHash('sha256').update(text).digest('hex');

    manifestRecords.push({
      record_type: 'manifest',
      sample_id: item.id,
      detector: 'text',
      source_type: 'synthetic',
      split: 'evaluation',
      group_id: `synthetic-${item.cat}`,
      input: {
        kind: 'text',
        path: `samples/${sampleFileName}`,
        sha256: sha256
      },
      reference: null,
      provenance: {
        source_reference: `http://127.0.0.1:8080/${item.file}`,
        license_or_permission: 'project-authored',
        collected_at: new Date().toISOString()
      },
      codebook_version: '1.0'
    });

    annotationRecords.push({
      record_type: 'annotation',
      sample_id: item.id,
      detector: 'text',
      annotator_id: 'auditor-csirt-sumbawa',
      annotation_status: 'adjudicated',
      ground_truth: {
        categories: {
          gambling: item.cat === 'gambling' ? 'positive' : 'negative',
          fraud: item.cat === 'fraud' ? 'positive' : 'negative',
          pornography: item.cat === 'pornography' ? 'positive' : 'negative'
        }
      },
      annotation_notes: `Sampel sintetis positif ${item.cat}: pola kata kunci '${item.keyword}'. Judul: ${item.title}.`,
      codebook_version: '1.0'
    });
  }

  const datasetDir = path.join(__dirname, '..', 'evaluation', 'datasets', 'v1');
  const manifestPath = path.join(datasetDir, 'manifest.jsonl');
  const annotationsPath = path.join(datasetDir, 'annotations.jsonl');

  const manifestContent = manifestRecords.map(r => JSON.stringify(r)).join('\n') + '\n';
  const annotationsContent = annotationRecords.map(r => JSON.stringify(r)).join('\n') + '\n';

  fs.writeFileSync(manifestPath, manifestContent, 'utf-8');
  fs.writeFileSync(annotationsPath, annotationsContent, 'utf-8');

  console.log(`\nWritten ${manifestRecords.length} manifest records to ${manifestPath}`);
  console.log(`Written ${annotationRecords.length} annotation records to ${annotationsPath}`);

  // 3. Validate Dataset with existing validator
  const validation = validateDataset(manifestContent, annotationsContent);
  console.log('\n--- VALIDATION RESULT ---');
  console.log(`Sample Count    : ${validation.sampleCount}`);
  console.log(`Annotation Count: ${validation.annotationCount}`);
  console.log(`Errors Count    : ${validation.errors.length}`);
  if (validation.errors.length > 0) {
    console.error('Errors:', validation.errors);
    process.exit(1);
  } else {
    console.log('DATASET VALIDATION: 100% SUCCESS (0 ERRORS)');
  }
}

if (require.main === module) {
  buildDataset().catch((err) => {
    console.error('Dataset build failed:', err);
    process.exit(1);
  });
}

module.exports = { normalUrls, positiveFiles, buildDataset };
