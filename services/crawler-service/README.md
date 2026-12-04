# Crawler Service

Crawler HTML sequential yang sopan, aman, dan patuh aturan untuk mengambil halaman web dalam scope host yang secara eksplisit diizinkan. Didesain untuk keperluan penelitian akademis pada pemantauan konten negatif situs web Pemerintah Kabupaten Sumbawa (`sumbawakab.go.id`).

> [!WARNING]
> **Pemberitahuan Kepatuhan & Izin:**
> Dilarang merayap (crawl) situs web Pemerintah Kabupaten Sumbawa atau situs OPD tanpa izin tertulis dari pengelola (Dinas Komunikasi, Informatika, Statistik dan Persandian Kabupaten Sumbawa). Seluruh pengujian dan pengembangan harus menggunakan server loopback (`127.0.0.1`). Crawler menggunakan identitas jujur (`AcademicResearchCrawler/1.0`), tidak meniru browser, dan akan langsung berhenti jika server menolak (HTTP 403/429).

---

## Arsitektur & Fitur Utama

1. **Rate Limiting Sopan & Jeda Acak:**
   - Mendukung jeda statis (`requestDelayMs`) maupun jeda acak seragam (jitter) antara `[requestDelayMs, requestDelayMaxMs]`.
   - Menghormati direktif `Crawl-delay` dari `robots.txt`. Jeda efektif dihitung per request: $\max(\text{jeda acak}, \text{Crawl-delay})$.
   - Jika `Crawl-delay` melebihi 60 detik, crawler berhenti untuk host tersebut dengan kode `CRAWL_DELAY_TOO_LARGE`.
   - Perayapan bersifat **sekuensial** (1 request pada satu waktu, tanpa paralelisme liar).

2. **Kepatuhan robots.txt Lengkap:**
   - Mendukung direktif `User-agent`, `Allow`, `Disallow`, wildcard `*`, end-anchor `$`, `Crawl-delay`, dan `Sitemap`.
   - Aturan untuk grup user-agent spesifik (`AcademicResearchCrawler/1.0`) lebih diutamakan daripada grup wildcard `*`.
   - `Sitemap` global dicatat dan dikembalikan dalam ringkasan (`summary.sitemaps`).
   - Mode evaluasi cepat robots tersedia melalui flag `--check-robots`.

3. **Manajemen Sesi, Cookie & Header Sopan:**
   - **Cookie Jar In-Memory:** Mengelola cookie sesi per host secara in-memory (tidak pernah disimpan ke disk) dari header `Set-Cookie` pada setiap respons (termasuk redirect), dan mengirimkannya kembali melalui header `Cookie`.
   - **Warm-up Homepage:** Opsi `sessionWarmup: true` melakukan GET ke homepage `<origin>/` sebelum menuju halaman target, tunduk pada robots.txt dan rate limiter, serta tidak mengurangi kuota `maxPages`.
   - **Header Standar:** Mengirim `Accept: text/html, text/plain;q=0.9, */*;q=0.1`, `Accept-Language: id-ID,id;q=0.9,en;q=0.8`, dan `Referer` sesuai URL halaman perujuk tautan.

4. **Retry Terkendali dengan Exponential Backoff:**
   - Maksimal 2 kali percobaan ulang (total 3 percobaan) untuk kesalahan transien: `REQUEST_TIMEOUT`, `ECONNRESET`, `EAI_AGAIN`, dan HTTP `502`, `503`, `504`.
   - Exponential backoff bertingkat (dasar 2 detik, 4 detik, ditambah jitter kecil).
   - Menghormati header `Retry-After` pada status 503 selama tidak melebihi 60 detik.
   - Tidak melakukan retry pada galat klien (4xx), HTTP 500, penolakan robots, host tak diizinkan, SSRF, respons non-HTML, atau halaman tantangan WAF.

5. **Penghentian Dini pada 403 & 429:**
   - Jika server mengembalikan HTTP 403 (`ACCESS_DENIED`) atau 429 (`RATE_LIMITED`): crawler langsung **menghentikan seluruh perayapan tanpa retry**, tidak mengirim request lagi ke host tersebut, mencatat URL pemicu, dan mengembalikan hasil parsial yang telah terkumpul.
   - Endpoint `POST /api/v1/crawl` menyertakan `data.summary` lengkap.

6. **Filter Tautan Non-HTML:**
   - Tautan dengan ekstensi berkas non-HTML umum (`.pdf`, `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.svg`, `.ico`, `.zip`, `.rar`, `.7z`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.ppt`, `.pptx`, `.mp3`, `.mp4`, `.avi`) tidak dimasukkan ke antrean perayapan, namun tetap dicatat pada properti `links` halaman.

7. **Deteksi Pasif WAF/CDN:**
   - Mendeteksi penanda WAF secara pasif dari header (`cf-mitigated`, `server: cloudflare`, `cf-ray`, `x-sucuri-id`, `x-iinfo`) dan penanda halaman tantangan bot ("Just a moment...", "Attention Required", "Checking your browser").
   - Halaman tantangan berstatus 200 atau 503 menghentikan perayapan dengan alasan `WAF_CHALLENGE` tanpa percobaan ulang.

---

## Konfigurasi

Contoh konfigurasi `crawler-config.json`:

```json
{
  "startUrl": "http://127.0.0.1:8080/index.html",
  "allowedHosts": ["127.0.0.1"],
  "maxDepth": 2,
  "maxPages": 20,
  "requestDelayMs": 1000,
  "requestDelayMaxMs": 2000,
  "requestTimeoutMs": 10000,
  "sessionWarmup": true
}
```

### Keterangan Parameter

- `startUrl` *(wajib)*: URL awal (HTTP/HTTPS) dan host harus terdaftar di `allowedHosts`.
- `allowedHosts` *(wajib)*: Array hostname yang diizinkan secara exact match. Subdomain harus didaftarkan tersendiri.
- `maxDepth` *(wajib)*: Kedalaman perayapan (0 = hanya startUrl, 1 = tautan langsung dari startUrl, dst.).
- `maxPages` *(wajib)*: Batas maksimal halaman yang diproses, termasuk yang gagal/diblokir robots.
- `requestDelayMs` *(wajib)*: Jeda minimum antar HTTP request dalam milidetik (misal 1000).
- `requestDelayMaxMs` *(opsional)*: Batas atas jeda acak dalam milidetik (harus $\ge$ `requestDelayMs`).
- `requestTimeoutMs` *(wajib)*: Batas waktu tunggu per HTTP request dalam milidetik.
- `sessionWarmup` *(opsional, default `false`)*: Mengaktifkan pemanasan sesi ke homepage sebelum perayapan halaman awal.

### Preset untuk Situs Nyata (Setelah Mendapat Izin)

Gunakan parameter sopan berikut saat memindai situs produksi setelah mengantongi izin tertulis:

```json
{
  "requestDelayMs": 4000,
  "requestDelayMaxMs": 8000,
  "maxPages": 20,
  "requestTimeoutMs": 20000,
  "sessionWarmup": true
}
```

---

## Penggunaan CLI

CLI mewajibkan berkas konfigurasi sebagai parameter utama:

```powershell
node src/cli.js <path-ke-crawler-config.json> [opsi]
```

### Flag CLI

- `--max-pages <n>`: Menimpa nilai `maxPages` dari file konfigurasi.
- `--output <path>`: Menentukan path file output (default: `hasil_data.json` di direktori kerja).
- `--no-detection`: Menjalankan perayap tanpa Text Detection Service (`skipTextDetection`).
- `--stdout`: Mencetak array JSON hasil lengkap ke stdout.
- `--check-robots`: Hanya memeriksa `robots.txt` pada host target dan mencetak laporan kepatuhan tanpa mengambil halaman konten.

### Format Berkas Ekspor (`hasil_data.json`)

Ekspor berkas ditulis secara **atomik** (tulis berkas sementara lalu rename) dan **bertahap** (diperbarui setiap halaman selesai). Berkas diformat UTF-8 tanpa menyertakan raw `html` dan `links` untuk efisiensi penyimpanan:

```json
{
  "meta": {
    "stoppedEarly": false,
    "stopReason": null,
    "stopStatus": null,
    "retryAfter": null,
    "blockedBy": null,
    "pagesProcessed": 1,
    "startedAt": "2026-11-23T10:00:00.000Z",
    "finishedAt": "2026-11-23T10:00:05.000Z",
    "userAgent": "AcademicResearchCrawler/1.0",
    "delay": {
      "minMs": 4000,
      "maxMs": 8000,
      "crawlDelayMs": null
    },
    "sitemaps": []
  },
  "pages": [
    {
      "url": "http://127.0.0.1:8080/index.html",
      "status": 200,
      "depth": 0,
      "title": "Judul Halaman",
      "text": "Teks ekstraksi halaman",
      "fetchedAt": "2026-11-23T10:00:02.000Z",
      "success": true
    }
  ]
}
```

### Logging

Log aktivitas dicetak ke konsol terminal dan di-append ke `crawler.log` di direktori kerja. Log **tidak memuat** nilai cookie, header `Set-Cookie`, query string URL, maupun teks HTML lengkap.

### Kode Keluar CLI (Exit Code)

- `0`: Selesai normal (atau `--check-robots` diizinkan).
- `1`: Galat konfigurasi atau kegagalan runtime internal.
- `2`: Berhenti dini karena penolakan server (`ACCESS_DENIED`, `RATE_LIMITED`, `CRAWL_DELAY_TOO_LARGE`, `WAF_CHALLENGE`, atau `SIGINT`).
- `3`: Pada mode `--check-robots` jika URL dilarang atau robots.txt tidak dapat diakses.

---

## Jika Diblokir WAF / CDN

Situs web instansi pemerintah umumnya dilindungi oleh CDN/WAF (seperti Cloudflare, Sucuri, atau Imperva). Jika crawler menerima pesan blokir:

1. **Cara Membaca Pesan Blokir:**
   - Bila `summary.stopReason = "ACCESS_DENIED"` dan `summary.blockedBy = "cloudflare"`, request ditolak oleh aturan firewall Cloudflare.
   - Bila `summary.stopReason = "RATE_LIMITED"` (`HTTP 429`), server atau WAF membatasi frekuensi request. Periksa `summary.retryAfter`.
   - Bila `summary.stopReason = "WAF_CHALLENGE"`, server menampilkan halaman interstitial verifikasi bot (misalnya Cloudflare "Just a moment..."). Crawler dilarang mencoba menembus verifikasi ini.

2. **Pengajuan Whitelist ke Pengelola Situs:**
   Sampaikan surat/permohonan resmi kepada pengelola domain (Diskominfotiks Kab. Sumbawa) dengan melampirkan informasi teknis berikut:
   - **User-Agent persis:** `AcademicResearchCrawler/1.0`
   - **IP Egress / Keluar Crawler:** Alamat IP publik mesin tempat crawler dijalankan (dapat dicek via `curl ifconfig.me`).
   - **Jadwal Perayapan:** Hari dan rentang jam pelaksanaan perayapan (sebaiknya di luar jam kerja sibuk, misalnya malam hari pukul 21:00 – 05:00 WITA).
   - **Batas Laju Permintaan:** Jeda 4–8 detik per request, sequential (1 request pada satu waktu).

---

## HTTP REST API

Untuk integrasi microservice dengan Aggregator:

- `GET /health`: Pemeriksaan kesehatan service.
- `POST /api/v1/crawl`: Menerima JSON body konfigurasi perayap, mengembalikan `{ success: true, data: { pages, summary } }`.

Jalankan API service dengan:

```powershell
npm run start:api
```

---

## Pengujian

Seluruh pengujian menggunakan HTTP loopback dan fixture lokal:

```powershell
# Jalankan test suite crawler
npm test
```
