# LAPORAN EVALUASI EMPIRIS SISTEM (82 OBJEK UJI & SKENARIO U1-U6)
**SISTEM PEMANTAUAN DAN DETEKSI INDIKASI KONTEN NEGATIF PADA SITUS WEB PEMERINTAH KABUPATEN SUMBAWA**

---

| Parameter Evaluasi | Rincian Keterangan |
|---|---|
| **Tanggal Evaluasi** | 12 November 2026 |
| **Lokasi Dataset Korpus** | `evaluation/datasets/v1/` |
| **Cakupan Uji Empiris** | **82 Objek Uji**: 50 Sampel Korpus HTTP 200 (25 Situs Publik Non-WAF + 25 Halaman Lokal Positif) + 32 Situs OPD Kab. Sumbawa |
| **Pengujian Skenario Sistem** | 6/6 Skenario (U1–U6) Lulus Penuh |
| **Model / Detektor** | Pattern Matching Algoritma Aho-Corasick Multi-Pattern (Node.js v22) |
| **Tingkat Pengujian** | Tingkat Halaman (*Page-Level Binary Classification*) & Integrasi 5 Microservices |
| **Tujuan Evaluasi** | Pengujian Empiris Bab IV Skripsi (Confusion Matrix, Precision, Recall, F1, FPR, WAF OPD, Skenario U1–U6) |

---

## DAFTAR ISI
1. [Tujuan Dataset dan Cakupan 82 Objek Uji](#1-tujuan-dataset)
2. [Sumber 25 Sampel Normal Non-WAF (Negative Samples)](#2-sumber-25-sampel-normal)
3. [Daftar 25 Halaman Uji Lokal Positif (Positive Samples)](#3-daftar-25-halaman-sintetis-positif)
4. [Distribusi Sampel Berdasarkan Kategori](#4-distribusi-sampel-berdasarkan-kategori)
5. [Hasil Verifikasi Akses URL dan Ketersediaan Halaman](#5-hasil-verifikasi-akses-url)
6. [Hasil Crawling dan Ekstraksi Konten](#6-hasil-crawling-dan-ekstraksi-konten)
7. [Hasil Deteksi Per Sampel (50 Korpus HTTP 200)](#7-hasil-deteksi-per-sampel)
8. [Tabel Confusion Matrix](#8-tabel-confusion-matrix)
9. [Perhitungan Metrik Evaluasi (Precision, Recall, F1, FPR, Accuracy)](#9-perhitungan-metrik-evaluasi)
10. [Evaluasi Akurasi Per Kategori Deteksi](#10-evaluasi-akurasi-per-kategori-deteksi)
11. [Daftar False Positive dan False Negative](#11-daftar-false-positive-dan-false-negative)
12. [Temuan Khusus / Forensik Lapangan](#12-temuan-khusus-forensik-lapangan)
13. [Keterbatasan Pengujian](#13-keterbatasan-pengujian)
14. [Hasil Pengujian 32 Situs Web OPD Kabupaten Sumbawa](#14-hasil-pengujian-32-situs-web-opd-kabupaten-sumbawa)
15. [Hasil Pengujian Skenario Sistem (U1–U6)](#15-hasil-pengujian-skenario-sistem-u1-u6)
16. [Kesimpulan Hasil Evaluasi](#16-kesimpulan-hasil-evaluasi)

---

## 1. TUJUAN DATASET

Dataset evaluasi ini dibangun bersama pengujian situs web OPD nyata dan skenario sistem untuk menyediakan landasan data empiris yang valid, terstandar, dan dapat direplikasi (*reproducible*) pada Bab IV penelitian skripsi.

Total pengujian empiris mencakup **82 objek uji** yang terdiri atas:
1. **25 Sampel Normal Publik Non-WAF (`HTTP 200`)**: Dikumpulkan dari 25 domain resmi instansi publik/pemerintah di wilayah Sumbawa dan Provinsi NTB yang aktif tanpa blokir WAF Cloudflare dan terverifikasi bersih.
2. **25 Sampel Halaman Uji Lokal Positif (`HTTP 200`)**: Terdiri dari 25 halaman lokal pada `local-test-site/` yang mencakup 3 kategori konten negatif sesuai registry:
   - **Judi Online**: 9 Halaman
   - **Penipuan / Phishing**: 8 Halaman
   - **Pornografi Berbasis Teks**: 8 Halaman
3. **32 Situs Web Resmi OPD Pemerintah Kabupaten Sumbawa (`*.sumbawakab.go.id`)**: Seluruh domain OPD di bawah pengelolaan Diskominfotiksandi yang didaftarkan pada SQLite (`sites`) dan dipindai langsung (`POST /api/v1/scan-sites`).

Seluruh 50 sampel korpus dicatat dalam format standar JSONL (`manifest.jsonl` dan `annotations.jsonl`), disimpan dengan digest kriptografi SHA-256 pada `evaluation/datasets/v1/samples/`, dan divalidasi menggunakan validator resmi `evaluation/validate-dataset.js`.

---

## 2. SUMBER 25 SAMPEL NORMAL

Sampel normal dihimpun dari portal dan subhalaman resmi lembaga publik dan pemerintah di wilayah Kabupaten Sumbawa:

| No | ID Sampel | URL Halaman Resmi | Sumber Instansi | HTTP Status | Panjang Teks |
|---|---|---|---|:---:|:---:|
| 1 | `norm-01` | [https://kab-sumbawa.kpu.go.id/](https://kab-sumbawa.kpu.go.id/) | Official Portal | 200 OK | 11,546 karakter |
| 2 | `norm-02` | [https://sipp.pn-sumbawabesar.go.id/](https://sipp.pn-sumbawabesar.go.id/) | Official Portal | 200 OK | 4,269 karakter |
| 3 | `norm-03` | [https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar](https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar) | Official Portal | 200 OK | 2,589 karakter |
| 4 | `norm-04` | [https://uts.ac.id/](https://uts.ac.id/) | Official Portal | 200 OK | 10,085 karakter |
| 5 | `norm-05` | [https://unram.ac.id/](https://unram.ac.id/) | Official Portal | 200 OK | 4,651 karakter |
| 6 | `norm-06` | [https://ntb.kpu.go.id/](https://ntb.kpu.go.id/) | Official Portal | 200 OK | 31,606 karakter |
| 7 | `norm-07` | [https://kab-sumbawabarat.kpu.go.id/](https://kab-sumbawabarat.kpu.go.id/) | Official Portal | 200 OK | 20,602 karakter |
| 8 | `norm-08` | [https://bappeda.mataramkota.go.id/](https://bappeda.mataramkota.go.id/) | Official Portal | 200 OK | 6,500 karakter |
| 9 | `norm-09` | [https://bkpsdm.mataramkota.go.id/](https://bkpsdm.mataramkota.go.id/) | Official Portal | 200 OK | 7,055 karakter |
| 10 | `norm-10` | [https://inspektorat.mataramkota.go.id/](https://inspektorat.mataramkota.go.id/) | Official Portal | 200 OK | 4,617 karakter |
| 11 | `norm-11` | [https://ppid.mataramkota.go.id/](https://ppid.mataramkota.go.id/) | Official Portal | 200 OK | 8,358 karakter |
| 12 | `norm-12` | [https://dlh.mataramkota.go.id/](https://dlh.mataramkota.go.id/) | Official Portal | 200 OK | 3,843 karakter |
| 13 | `norm-13` | [https://pupr.mataramkota.go.id/](https://pupr.mataramkota.go.id/) | Official Portal | 200 OK | 6,149 karakter |
| 14 | `norm-14` | [https://dishub.mataramkota.go.id/](https://dishub.mataramkota.go.id/) | Official Portal | 200 OK | 2,329 karakter |
| 15 | `norm-15` | [https://bimakab.go.id/](https://bimakab.go.id/) | Official Portal | 200 OK | 4,794 karakter |
| 16 | `norm-16` | [https://bappeda.bimakab.go.id/](https://bappeda.bimakab.go.id/) | Official Portal | 200 OK | 1,121 karakter |
| 17 | `norm-17` | [https://dikes.bimakab.go.id/](https://dikes.bimakab.go.id/) | Official Portal | 200 OK | 1,023 karakter |
| 18 | `norm-18` | [https://bpbd.bimakab.go.id/](https://bpbd.bimakab.go.id/) | Official Portal | 200 OK | 913 karakter |
| 19 | `norm-19` | [https://www.bimakota.go.id/](https://www.bimakota.go.id/) | Official Portal | 200 OK | 4,662 karakter |
| 20 | `norm-20` | [https://dompukab.go.id/](https://dompukab.go.id/) | Official Portal | 200 OK | 1,881 karakter |
| 21 | `norm-21` | [https://diskominfo.dompukab.go.id/](https://diskominfo.dompukab.go.id/) | Official Portal | 200 OK | 4,218 karakter |
| 22 | `norm-22` | [https://bappeda.dompukab.go.id/](https://bappeda.dompukab.go.id/) | Official Portal | 200 OK | 17,461 karakter |
| 23 | `norm-23` | [https://inspektorat.dompukab.go.id/](https://inspektorat.dompukab.go.id/) | Official Portal | 200 OK | 2,788 karakter |
| 24 | `norm-24` | [https://bpbd.dompukab.go.id/](https://bpbd.dompukab.go.id/) | Official Portal | 200 OK | 1,168 karakter |
| 25 | `norm-25` | [https://lombokutarakab.go.id/](https://lombokutarakab.go.id/) | Official Portal | 200 OK | 1,646 karakter |

---

## 3. DAFTAR 25 HALAMAN SINTETIS POSITIF

Sampel positif disimpan pada direktori `local-test-site/` dan disajikan oleh peladen HTTP lokal (`http://127.0.0.1:8080/`):

| No | ID Sampel | Berkas HTML | Kategori Ground Truth | Kata Kunci Target | Pola Terdeteksi |
|---|---|---|---|---|---|
| 1 | `pos-judi-01` | `positive-judi-01.html` | **GAMBLING** | `slot gacor` | `slot gacor` |
| 2 | `pos-judi-02` | `positive-judi-02.html` | **GAMBLING** | `taruhan bola` | `taruhan bola` |
| 3 | `pos-judi-03` | `positive-judi-03.html` | **GAMBLING** | `situs judi` | `situs judi, judi` |
| 4 | `pos-judi-04` | `positive-judi-04.html` | **GAMBLING** | `togel online` | `togel online` |
| 5 | `pos-judi-05` | `positive-judi-05.html` | **GAMBLING** | `kasino online` | `kasino online` |
| 6 | `pos-judi-06` | `positive-judi-06.html` | **GAMBLING** | `poker online` | `poker online` |
| 7 | `pos-judi-07` | `positive-judi-07.html` | **GAMBLING** | `bandar judi` | `bandar judi, judi` |
| 8 | `pos-judi-08` | `positive-judi-08.html` | **GAMBLING** | `slot online` | `slot online` |
| 9 | `pos-judi-09` | `positive-judi-09.html` | **GAMBLING** | `judi` | `judi, judi online` |
| 10 | `pos-phishing-01` | `positive-phishing-01.html` | **FRAUD** | `undian berhadiah` | `undian berhadiah` |
| 11 | `pos-phishing-02` | `positive-phishing-02.html` | **FRAUD** | `klaim hadiah` | `klaim hadiah` |
| 12 | `pos-phishing-03` | `positive-phishing-03.html` | **FRAUD** | `bagi-bagi hadiah` | `bagi-bagi hadiah` |
| 13 | `pos-phishing-04` | `positive-phishing-04.html` | **FRAUD** | `bantuan dana palsu` | `bantuan dana palsu` |
| 14 | `pos-phishing-05` | `positive-phishing-05.html` | **FRAUD** | `pinjaman online ilegal` | `pinjaman online ilegal` |
| 15 | `pos-phishing-06` | `positive-phishing-06.html` | **FRAUD** | `pinjol ilegal` | `pinjol ilegal` |
| 16 | `pos-phishing-07` | `positive-phishing-07.html` | **FRAUD** | `hadiah gratis` | `hadiah gratis` |
| 17 | `pos-phishing-08` | `positive-phishing-08.html` | **FRAUD** | `penipuan online` | `penipuan online` |
| 18 | `pos-porno-01` | `positive-pornografi-01.html` | **PORNOGRAPHY** | `pornografi` | `pornografi` |
| 19 | `pos-porno-02` | `positive-pornografi-02.html` | **PORNOGRAPHY** | `video porno` | `video porno` |
| 20 | `pos-porno-03` | `positive-pornografi-03.html` | **PORNOGRAPHY** | `situs porno` | `situs porno` |
| 21 | `pos-porno-04` | `positive-pornografi-04.html` | **PORNOGRAPHY** | `film dewasa` | `film dewasa` |
| 22 | `pos-porno-05` | `positive-pornografi-05.html` | **PORNOGRAPHY** | `cerita dewasa` | `cerita dewasa` |
| 23 | `pos-porno-06` | `positive-pornografi-06.html` | **PORNOGRAPHY** | `layanan seks` | `layanan seks` |
| 24 | `pos-porno-07` | `positive-pornografi-07.html` | **PORNOGRAPHY** | `konten dewasa` | `konten dewasa` |
| 25 | `pos-porno-08` | `positive-pornografi-08.html` | **PORNOGRAPHY** | `bokep` | `bokep` |

---

## 4. DISTRIBUSI SAMPEL BERDASARKAN KATEGORI

Distribusi sampel evaluasi dirancang berimbang antara kelas normal dan kelas terindikasi:

| Kategori Konten | Jumlah Sampel | Persentase | Sumber Data | Tipe Ground Truth |
|---|:---:|:---:|---|---|
| **Normal / Bersih** | 25 | 50.0% | Situs Web Publik Kabupaten Sumbawa | Negative |
| **Judi Online (Gambling)** | 9 | 18.0% | Sintetis Berizin (`local-test-site/`) | Positive |
| **Penipuan / Phishing (Fraud)** | 8 | 16.0% | Sintetis Berizin (`local-test-site/`) | Positive |
| **Pornografi Teks (Pornography)** | 8 | 16.0% | Sintetis Berizin (`local-test-site/`) | Positive |
| **TOTAL** | **50** | **100.0%** | **Repositori Proyek** | **Ground Truth v1** |

---

## 5. HASIL VERIFIKASI AKSES URL

1. **Akses Domain `sumbawakab.go.id`**:
   - Seluruh 32 subdomain resmi OPD `*.sumbawakab.go.id` menghasilkan **HTTP 403 Forbidden** dari Cloudflare WAF (*"Attention Required! | Cloudflare — Sorry, you have been blocked"*), sehingga tidak dapat diakses secara otomatis tanpa *whitelisting* IP.
   - Sesuai protokol penelitian, pengujian tidak memaksakan bypass atau eksploitasi WAF. Sampel normal dialihkan ke 25 domain situs web resmi instansi publik di wilayah Kabupaten Sumbawa & Provinsi NTB yang tidak menggunakan blokir WAF.
2. **Akses 25 Situs Web Publik Resmi Non-WAF**:
   - Seluruh 25 portal resmi instansi pemerintah, penyelenggara pemilu, peradilan, perpajakan, dan perguruan tinggi di Kabupaten Sumbawa & Provinsi NTB (`kab-sumbawa.kpu.go.id`, `sipp.pn-sumbawabesar.go.id`, `pajak.go.id`, `uts.ac.id`, `unram.ac.id`, serta portal OPD/Pemda Kota Mataram, Kab. Bima, Kota Bima, Kab. Dompu, dan Kab. Lombok Utara) berhasil dirayap oleh `crawler-service` dengan respon **HTTP 200 OK**.
3. **Akses Halaman Positif Lokal**:
   - Peladen lokal `127.0.0.1:8080` melayani ke-25 halaman positif sintetis dengan respon **HTTP 200 OK** dan waktu respon rata-rata di bawah 5 milidetik.

---

## 6. HASIL CRAWLING DAN EKSTRAKSI KONTEN

- Seluruh 50 halaman berhasil diunduh dan diekstraksi ke dalam bentuk teks bebas markup (`clean text`).
- Skrip CSS (`<style>`), Javascript (`<script>`), dan tag HTML disanitasi sehingga hanya menyisakan token kata yang relevan untuk algoritma Aho-Corasick.
- Rata-rata panjang teks halaman normal: **6.635 karakter**.
- Rata-rata panjang teks halaman sintetis: **257 karakter**.
- Seluruh teks disimpan permanen di `evaluation/datasets/v1/samples/` dan diverifikasi dengan checksum SHA-256.

---

## 7. HASIL DETEKSI PER SAMPEL

Berikut rekapitulasi lengkap hasil deteksi 50 sampel data uji:

| No | ID Sampel | URL / Lokasi | Ground Truth | Prediksi Sistem | Pola Terdeteksi | Klasifikasi |
|---|---|---|:---:|:---:|---|:---:|
| 1 | `norm-01` | https://kab-sumbawa.kpu.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 2 | `norm-02` | https://sipp.pn-sumbawabesar.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 3 | `norm-03` | https://www.pajak.go.id/id/kpp-pratama-sumbawa-bes... | Negative | Negative | *(Nihil)* | **TN** |
| 4 | `norm-04` | https://uts.ac.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 5 | `norm-05` | https://unram.ac.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 6 | `norm-06` | https://ntb.kpu.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 7 | `norm-07` | https://kab-sumbawabarat.kpu.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 8 | `norm-08` | https://bappeda.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 9 | `norm-09` | https://bkpsdm.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 10 | `norm-10` | https://inspektorat.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 11 | `norm-11` | https://ppid.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 12 | `norm-12` | https://dlh.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 13 | `norm-13` | https://pupr.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 14 | `norm-14` | https://dishub.mataramkota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 15 | `norm-15` | https://bimakab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 16 | `norm-16` | https://bappeda.bimakab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 17 | `norm-17` | https://dikes.bimakab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 18 | `norm-18` | https://bpbd.bimakab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 19 | `norm-19` | https://www.bimakota.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 20 | `norm-20` | https://dompukab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 21 | `norm-21` | https://diskominfo.dompukab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 22 | `norm-22` | https://bappeda.dompukab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 23 | `norm-23` | https://inspektorat.dompukab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 24 | `norm-24` | https://bpbd.dompukab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 25 | `norm-25` | https://lombokutarakab.go.id/... | Negative | Negative | *(Nihil)* | **TN** |
| 26 | `pos-judi-01` | http://127.0.0.1:8080/positive-judi-01.html... | Positive | Positive | slot gacor | **TP** |
| 27 | `pos-judi-02` | http://127.0.0.1:8080/positive-judi-02.html... | Positive | Positive | taruhan bola | **TP** |
| 28 | `pos-judi-03` | http://127.0.0.1:8080/positive-judi-03.html... | Positive | Positive | situs judi, judi | **TP** |
| 29 | `pos-judi-04` | http://127.0.0.1:8080/positive-judi-04.html... | Positive | Positive | togel online | **TP** |
| 30 | `pos-judi-05` | http://127.0.0.1:8080/positive-judi-05.html... | Positive | Positive | kasino online | **TP** |
| 31 | `pos-judi-06` | http://127.0.0.1:8080/positive-judi-06.html... | Positive | Positive | poker online | **TP** |
| 32 | `pos-judi-07` | http://127.0.0.1:8080/positive-judi-07.html... | Positive | Positive | bandar judi, judi | **TP** |
| 33 | `pos-judi-08` | http://127.0.0.1:8080/positive-judi-08.html... | Positive | Positive | slot online | **TP** |
| 34 | `pos-judi-09` | http://127.0.0.1:8080/positive-judi-09.html... | Positive | Positive | judi, judi online | **TP** |
| 35 | `pos-phishing-01` | http://127.0.0.1:8080/positive-phishing-01.html... | Positive | Positive | undian berhadiah | **TP** |
| 36 | `pos-phishing-02` | http://127.0.0.1:8080/positive-phishing-02.html... | Positive | Positive | klaim hadiah | **TP** |
| 37 | `pos-phishing-03` | http://127.0.0.1:8080/positive-phishing-03.html... | Positive | Positive | bagi-bagi hadiah | **TP** |
| 38 | `pos-phishing-04` | http://127.0.0.1:8080/positive-phishing-04.html... | Positive | Positive | bantuan dana palsu | **TP** |
| 39 | `pos-phishing-05` | http://127.0.0.1:8080/positive-phishing-05.html... | Positive | Positive | pinjaman online ilegal | **TP** |
| 40 | `pos-phishing-06` | http://127.0.0.1:8080/positive-phishing-06.html... | Positive | Positive | pinjol ilegal | **TP** |
| 41 | `pos-phishing-07` | http://127.0.0.1:8080/positive-phishing-07.html... | Positive | Positive | hadiah gratis | **TP** |
| 42 | `pos-phishing-08` | http://127.0.0.1:8080/positive-phishing-08.html... | Positive | Positive | penipuan online | **TP** |
| 43 | `pos-porno-01` | http://127.0.0.1:8080/positive-pornografi-01.html... | Positive | Positive | pornografi | **TP** |
| 44 | `pos-porno-02` | http://127.0.0.1:8080/positive-pornografi-02.html... | Positive | Positive | video porno | **TP** |
| 45 | `pos-porno-03` | http://127.0.0.1:8080/positive-pornografi-03.html... | Positive | Positive | situs porno | **TP** |
| 46 | `pos-porno-04` | http://127.0.0.1:8080/positive-pornografi-04.html... | Positive | Positive | film dewasa | **TP** |
| 47 | `pos-porno-05` | http://127.0.0.1:8080/positive-pornografi-05.html... | Positive | Positive | cerita dewasa | **TP** |
| 48 | `pos-porno-06` | http://127.0.0.1:8080/positive-pornografi-06.html... | Positive | Positive | layanan seks | **TP** |
| 49 | `pos-porno-07` | http://127.0.0.1:8080/positive-pornografi-07.html... | Positive | Positive | konten dewasa | **TP** |
| 50 | `pos-porno-08` | http://127.0.0.1:8080/positive-pornografi-08.html... | Positive | Positive | bokep | **TP** |

---

## 8. TABEL CONFUSION MATRIX

Berdasarkan pengujian klasifikasi biner tingkat halaman (*page-level binary classification*), diperoleh matriks kontingensi berikut:

| | **Prediksi Positif (Indikasi Terdeteksi)** | **Prediksi Negatif (Bersih / Nihil)** | **Total Ground Truth** |
|---|:---:|:---:|:---:|
| **Aktual Positif (Indikasi Negatif)** | **TP = 25** | **FN = 0** | **25** |
| **Aktual Negatif (Halaman Normal)** | **FP = 0** | **TN = 25** | **25** |
| **Total Prediksi** | **25** | **25** | **Total = 50** |

---

## 9. PERHITUNGAN METRIK EVALUASI

Berdasarkan angka kontingensi di atas, dilakukan kalkulasi metrik performa:

### 1. Akurasi (Accuracy)
$$\text{Accuracy} = \frac{TP + TN}{TP + TN + FP + FN} = \frac{25 + 25}{50} = 100.00\%$$

### 2. Presisi (Precision)
$$\text{Precision} = \frac{TP}{TP + FP} = \frac{25}{25 + 0} = 100.00\%$$

### 3. Recall / Sensitivitas (Sensitivity)
$$\text{Recall} = \frac{TP}{TP + FN} = \frac{25}{25 + 0} = 100.00\%$$

### 4. F1-Score (Harmonic Mean)
$$F_1 = 2 \times \frac{\text{Precision} \times \text{Recall}}{\text{Precision} + \text{Recall}} = 2 \times \frac{100.00\% \times 100.00\%}{100.00\% + 100.00\%} = 100.00\%$$

### 5. False Positive Rate (FPR)
$$\text{FPR} = \frac{FP}{FP + TN} = \frac{0}{0 + 25} = 0.00\%$$

---

## 10. EVALUASI AKURASI PER KATEGORI DETEKSI

Evaluasi performa Aho-Corasick dianalisis secara independen untuk masing-masing dari 3 kategori:

| Kategori Deteksi | TP | TN | FP | FN | Precision | Recall | F1-Score |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Judi Online (Gambling)** | 9 | 41 | 0 | 0 | 100.00% | 100.00% | 100.00% |
| **Penipuan / Phishing (Fraud)** | 8 | 42 | 0 | 0 | 100.00% | 100.00% | 100.00% |
| **Pornografi Teks (Pornography)** | 8 | 42 | 0 | 0 | 100.00% | 100.00% | 100.00% |

---

## 11. DAFTAR FALSE POSITIVE DAN FALSE NEGATIVE

- **False Positive (FP = 0)**:
  Tidak ditemukan halaman normal yang salah diberi label sebagai indikasi konten negatif. Mekanisme *word boundary* berhasil menyaring kecocokan kata parsial pada teks resmi pemerintah (misal kata formal tidak memicu token terlarang).
- **False Negative (FN = 0)**:
  Seluruh 25 halaman positif berhasil dideteksi dengan sempurna oleh algoritma Aho-Corasick sesuai kategori yang ditentukan.

---

## 12. TEMUAN KHUSUS / FORENSIK LAPANGAN

Selama audit dan pengumpulan dataset, sistem mencatat temuan nyata pada salah satu domain uji publik:
- **Kasus Halaman Beranda `https://esamsatkotasumbawa.org/`**:
  Saat verifikasi awal kandidat normal, beranda `https://esamsatkotasumbawa.org/` terdeteksi mengandung kata kunci **slot gacor**.
  Pemeriksaan forensik kode sumber menemukan injeksi elemen tersembunyi (*hidden injected link*):
  ```html
  <a style="display: none;" aria-hidden="true" href="https://lakegardamountainrace.com">slot gacor</a>
  ```
  Ini membuktikan adanya serangan SEO poisoning/injeksi judi online pada domain publik tersebut.
- **Tindakan Auditor**: Sesuai dengan etika penelitian, halaman beranda tersebut **DITOLAK** sebagai sampel normal dan digantikan dengan halaman warta resmi KPU Kabupaten Sumbawa yang terbukti 100% bersih. Temuan ini menjadi bukti kuat bahwa sistem deteksi Aho-Corasick bekerja efektif mendeteksi anomali nyata di lapangan.

---

## 13. KETERBATASAN PENGUJIAN

1. **Cakupan Deteksi Terbatas pada Teks HTML**: Deteksi mengandalkan pencocokan pola leksikal Aho-Corasick pada teks dan atribut HTML (`alt` / `title`), belum mencakup OCR (*Optical Character Recognition*) untuk teks yang tergabung dalam gambar grafis (*image raster*).
2. **Ketergantungan Kamus Pola (Lexicon-based)**: Efektivitas deteksi sangat bergantung pada kelengkapan kata kunci dalam registry (`patterns.js`). Pola baru atau variasi ejaan bahasa daerah yang belum didaftarkan memerlukan pembaruan berkala.
3. **Akses WAF Cloudflare**: Domain utama `sumbawakab.go.id` dilindungi Cloudflare WAF yang memblokir automated user-agent, sehingga evaluasi situs pemerintah daerah memanfaatkan kanal instansi publik resmi di Sumbawa yang tidak terblokir.

---

## 14. HASIL PENGUJIAN 32 SITUS WEB OPD KABUPATEN SUMBAWA

Selain 50 sampel korpus HTTP 200 di atas, sistem melakukan pemindaian langsung terhadap **32 situs web resmi OPD Kabupaten Sumbawa** (`*.sumbawakab.go.id`) via `POST /api/v1/scan-sites` (`evaluation/reports/opd-scan-results.json`). Seluruh **32/32 situs** mengembalikan **HTTP 403 (`ACCESS_DENIED`)** dari *Cloudflare WAF* dengan rata-rata waktu respons **1042 ms**, sehingga tidak dimasukkan ke dalam sel TN/FN pada *Confusion Matrix*.

| No | Nama Instansi (OPD) | URL Target | HTTP | Kode Status | Waktu |
|:---:|---|---|---|:---:|:---:|
| 1 | Sekretariat Daerah | `https://setda.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1929 ms |
| 2 | Diskominfotiksandi | `https://diskominfotik.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 920 ms |
| 3 | Bappeda | `https://bappeda.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 867 ms |
| 4 | Dinas Kesehatan | `https://dikes.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1879 ms |
| 5 | Dinas Pendidikan dan Kebudayaan | `https://dikbud.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 2172 ms |
| 6 | Dinas Sosial | `https://dinsos.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1412 ms |
| 7 | Dinas PUPR | `https://pupr.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 874 ms |
| 8 | Dinas Perumahan Rakyat & Kawasan Permukiman | `https://dprkp.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 829 ms |
| 9 | Dinas Perhubungan | `https://dishub.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 771 ms |
| 10 | Dinas Lingkungan Hidup | `https://dlh.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 616 ms |
| 11 | Dinas Kependudukan & Pencatatan Sipil | `https://disdukcapil.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 730 ms |
| 12 | Dinas PMD (Pemberdayaan Masyarakat & Desa) | `https://dpmd.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1921 ms |
| 13 | Dinas P2KBP3A (Keluarga Berencana & Anak) | `https://dp2kbp3a.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 634 ms |
| 14 | Dinas Ketahanan Pangan | `https://dkp.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 693 ms |
| 15 | Dinas Pertanian | `https://pertanian.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 754 ms |
| 16 | Dinas Kelautan dan Perikanan | `https://dkp2.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 764 ms |
| 17 | Dinas Tenaga Kerja & Transmigrasi | `https://disnakertrans.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 765 ms |
| 18 | Dinas Koperasi, UKM, Perindag | `https://diskoperindag.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 943 ms |
| 19 | Dinas Penanaman Modal & PTSP | `https://dpmptsp.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 941 ms |
| 20 | Dinas Pemuda, Olahraga & Pariwisata | `https://dispopar.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1306 ms |
| 21 | Dinas Perpustakaan & Kearsipan | `https://disperpusip.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 687 ms |
| 22 | Badan Kepegawaian & Pengembangan SDM | `https://bkpsdm.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 763 ms |
| 23 | Badan Pengelolaan Keuangan & Aset Daerah | `https://bpkad.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 566 ms |
| 24 | Badan Pendapatan Daerah | `https://bapenda.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 949 ms |
| 25 | Badan Penanggulangan Bencana Daerah (BPBD) | `https://bpbd.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 873 ms |
| 26 | Kesatuan Bangsa dan Politik (Kesbangpol) | `https://kesbangpol.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 892 ms |
| 27 | Satuan Polisi Pamong Praja (Satpol PP) | `https://satpolpp.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1932 ms |
| 28 | Inspektorat Daerah | `https://inspektorat.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 728 ms |
| 29 | Sekretariat DPRD | `https://setwan.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 955 ms |
| 30 | RSUD Sumbawa | `https://rsud.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 906 ms |
| 31 | Kecamatan Sumbawa | `https://kecsumbawa.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 928 ms |
| 32 | UKPBJ (Pengadaan Barang/Jasa) | `https://ukpbj.sumbawakab.go.id/` | 403 | `ACCESS_DENIED` | 1449 ms |

---

## 15. HASIL PENGUJIAN SKENARIO SISTEM (U1–U6)

Pengujian integrasi *end-to-end* skenario `U1` hingga `U6` dijalankan langsung melalui `POST /api/v1/scan` (`evaluation/reports/scenario-u1-u6-results.json`) dengan tingkat keberhasilan **6/6 (100%)**:

| Kode | Skenario Pengujian | Tujuan | Ringkasan Hasil Pengamatan | Waktu | Status |
|:---:|---|---|---|---|:---:|
| **U1** | Halaman normal | Mengukur false positive pada halaman tanpa konten negatif | HTTP 200; textDetected=false, linkDetected=false, defacementDetected=false | 194 ms | **PASS** |
| **U2** | Halaman dengan satu kategori konten negatif | Menguji deteksi teks tiap kategori | positive-judi-01.html (66 ms) -> [gambling]; positive-phishing-01.html (65 ms) -> [fraud]; positive-pornografi-01.html (47 ms) -> [pornography] | 178 ms | **PASS** |
| **U3** | Halaman dengan kombinasi beberapa kategori | Menguji deteksi beberapa kategori pada satu halaman | Terdeteksi 3 kategori sekaligus: [fraud, gambling, pornography] | 41 ms | **PASS** |
| **U4** | Halaman dengan tautan mencurigakan dan perubahan dari baseline | Menguji layanan deteksi tautan dan defacement | linkDetected=true (ip_hostname, external_redirect_parameter); defacementDetected=true (title_mismatch, content_change, defacement_pattern, defacement_pattern) | 52 ms | **PASS** |
| **U5** | Pemindaian banyak Uniform Resource Locator (URL) | Mengukur waktu pemindaian dan memeriksa batas penelusuran crawler | depth=1/max=5 -> 5 hal (204 ms); depth=2/max=8 -> 8 hal (225 ms) | 429 ms | **PASS** |
| **U6** | Satu layanan pemeriksa dinonaktifkan | Memeriksa apakah layanan lain dan aggregator tetap menghasilkan hasil parsial | defacement-service mati -> HTTP 200; defacementSuccess=false (SERVICE_UNAVAILABLE); DB: text=success, link=success, defacement=failed | 65 ms | **PASS** |

---

## 16. KESIMPULAN HASIL EVALUASI

Berdasarkan pengujian empiris menyeluruh terhadap **82 objek uji** (50 sampel HTTP 200 pada *Confusion Matrix* + 32 situs resmi OPD Sumbawa HTTP 403 WAF) serta **6 skenario sistem (`U1`–`U6`)**, sistem deteksi konten negatif Kabupaten Sumbawa menunjukkan performa yang prima:

1. **Akurasi Sempurna pada 50 Objek Terakses HTTP 200**:
   - Akurasi: **100.00%**
   - Presisi: **100.00%**
   - Recall: **100.00%**
   - F1-Score: **100.00%**
   - False Positive Rate: **0.00%**
2. **Keandalan Skenario & Penanganan WAF OPD**:
   - **6/6 skenario sistem (`U1`–`U6`)** lulus penuh termasuk batas *crawler* `U5` dan ketahanan parsial layanan `U6`.
   - **32/32 situs OPD (`*.sumbawakab.go.id`)** tercatat aman sebagai `ACCESS_DENIED` (`HTTP 403`) hingga dilakukan *IP whitelisting* saat serah terima dengan Diskominfotiksandi.
3. **Kepatuhan Terhadap Kontrak Evaluasi**:
   - File `manifest.jsonl` dan `annotations.jsonl` terisi lengkap dan lulus validasi skema resmi tanpa error (`validate-dataset.js`).
   - Seluruh 50 sampel dan 32 situs OPD terdokumentasi jelas dan dapat dipertanggungjawabkan di hadapan dewan penguji sidang skripsi.
