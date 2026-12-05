# Dokumentasi Teknis & Bisnis: Katalog Logika Deteksi Anomali Data Karyawan (A01 – A06)

**Nama Modul:** Anomaly Detector Cockpit — Service Management Dashboard  
**Versi Dokumen:** 1.2 (28 Aturan Aktif: 24 Utama + 4 Aturan Tajam Baru; R06 & R11 di-takeout)  
**Terakhir Diperbarui:** 12 November 2026  
**Pemilik Proses:** Tim Service Management (SM) & Business Process Management (BPM)  
**File Implementasi:**
- Backend Query Engine: [`server.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/server.js#L583-L757)
- Frontend Konfigurasi & Eksport Excel: [`js/anomaly-cockpit.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/js/anomaly-cockpit.js#L55-L355)

---

## 1. Arsitektur Sumber Data BigQuery

Modul **Anomaly Detector Cockpit** berjalan menggunakan arsitektur *Hybrid Database* di Google Cloud Run (`hris-292403`), membaca langsung dari 2 tabel utama di Google BigQuery:

```mermaid
flowchart LR
    A["dw_data_quality.p_master_employee_data_dq<br/>(Tabel Master Snapshot Karyawan Aktif)"] --> C["Engine Deteksi 28 Aturan<br/>(server.js - /api/anomalies)"]
    B["dw_demography.p_exit_employee<br/>(Tabel Riwayat Karyawan Keluar)"] --> C
    C --> D["Dashboard UI Cockpit<br/>(Card Kategori A01-A06 & Grafik)"]
    C --> E["Export Kertas Kerja Excel<br/>(Per Kategori / Per Item)"]
```

| Peran Tabel | Project ID | Dataset | Nama Tabel | Kunci Utama (Join Key) |
| :--- | :--- | :--- | :--- | :--- |
| **Tabel Utama (Populasi Aktif)** | `hris-292403` | `dw_data_quality` | `p_master_employee_data_dq` | `personnel_number`, `submission_date`, `date_key` |
| **Tabel Pembanding Exit** | `hris-292403` | `dw_demography` | `p_exit_employee` | `personnel_number` |

---

## 2. Aturan Normalisasi Data Pra-Proses (Data Cleansing Rules)

Sebelum mengevaluasi 28 aturan anomali aktif, query di [`server.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/server.js#L594-L628) melakukan normalisasi terhadap nilai bawaan (*default sentinel*) dari SAP maupun HRIS manual agar tidak menimbulkan *false positive*:

> [!IMPORTANT]
> **1. Penanganan Tanggal Kosong Standar SAP (`1900-01-01`):**  
> Di SAP HCM, kolom tanggal yang kosong sering dikirim ke BigQuery sebagai `1900-01-01`. Oleh karena itu, seluruh kolom tanggal (`end_of_contract`, `date_of_birth`, `hiring_date`, `join_date`, `last_working_date`, `start_date_in_current_position`, `last_promotion_date`, `last_rotation_date`) yang bernilai `<= 1900-01-02` dikonversi menjadi `NULL` terlebih dahulu:
> ```sql
> IF(kolom_tanggal <= DATE '1900-01-02', NULL, kolom_tanggal)
> ```

> [!NOTE]
> **2. Penanganan Teks / NIK Kosong:**  
> Nilai string yang berisi spasi kosong `''`, tanda strip `'-'`, teks `'NULL'`/`'null'`, `'N/A'`, atau NIK atasan `'0'` / `'00000000'` dianggap sebagai **Kosong (`NULL`)**.

> [!TIP]
> **3. Penentuan Partisi Snapshot (`snap_key` & `snap_date`):**  
> Populasi snapshot terbaru difilter berdasarkan `COALESCE(date_key, submission_date)` (menggunakan `date_key` sebagai kunci partisi utama bulanan karena beberapa BU/entitas di dalam snapshot bulanan memiliki `submission_date` dari bulan sebelumnya):
> ```sql
> COALESCE(
>   SAFE.PARSE_DATE('%Y%m%d', CAST(COALESCE(date_key, submission_date) AS STRING)),
>   CURRENT_DATE()
> ) AS snap_date
> ```

---

## 3. Spesifikasi Lengkap 28 Logika Deteksi Anomali Aktif (A01 – A06)

### Kategori `A01` — Kontrak Kepegawaian (5 Aturan)

Fokus: Memastikan keselarasan antara jenis ikatan kerja (`work_contract`) dengan tanggal berakhir kontrak (`end_of_contract`) dan masa percobaan (*probation*).

| Kode & No | Nama Anomali | Prioritas | Kolom BigQuery | Logika Deteksi (Kondisi Terjaring Anomali) | Standar Parameter Seharusnya | Tindak Lanjut Tim SM |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **A01 — #1** (`R01`) | Permanent tapi ada *end of contract* | `MEDIUM` | `work_contract`, `end_of_contract` | `LOWER(TRIM(work_contract)) = 'permanent' AND end_of_contract IS NOT NULL` *(setelah `1900-01-01` diubah jadi `NULL`)* | Karyawan Permanent tidak memiliki tanggal berakhir kontrak (`NULL`). | Hapus/kosongkan tanggal *End of Contract* di SAP/HRIS karena status sudah Permanent. |
| **A01 — #2** (`R02`) | Kontrak/probation tanpa *end of contract* | `HIGH` | `work_contract`, `end_of_contract` | `LOWER(TRIM(work_contract)) IN ('contract', 'probation', 'pkwt') AND end_of_contract IS NULL` | Wajib memiliki tanggal akhir kontrak/probation yang valid. | Lengkapi tanggal akhir kontrak agar karyawan masuk ke radar evaluasi kontrak. |
| **A01 — #3** (`R03`) | Kontrak sudah habis (`< snapshot`) tapi masih aktif (non-permanen) | `URGENT` (`CRITICAL`) | `work_contract`, `end_of_contract`, `snap_date` | `LOWER(TRIM(work_contract)) NOT IN ('permanent', '') AND end_of_contract IS NOT NULL AND end_of_contract < snap_date` | Tanggal akhir kontrak `>= snap_date`, atau status karyawan sudah tidak aktif. | Cek apakah SK perpanjangan/pengangkatan belum diinput ke sistem atau karyawan sudah offboarding. |
| **A01 — #4** (`R04`) | Probation lebih dari 6 bulan sejak join | `URGENT` (`CRITICAL`) | `work_contract`, `join_date`, `snap_date` | `LOWER(TRIM(work_contract)) = 'probation' AND join_date IS NOT NULL AND DATE_DIFF(snap_date, join_date, DAY) > 183` | Masa probation maksimal 3–6 bulan (`<= 183` hari) sejak tanggal bergabung. | Tindak lanjuti hasil evaluasi probation dan perbarui status menjadi Permanent. |
| **A01 — #5** (`R05`) | Work contract kosong | `HIGH` | `work_contract` | `work_contract IS NULL OR TRIM(work_contract) IN ('', '-', 'NULL', 'null')` | Kolom `work_contract` wajib terisi (`Permanent`, `Contract`, atau `Probation`). | Lengkapi jenis ikatan kerja pada master data karyawan. |

---

### Kategori `A02` — Logika Tanggal / Date Chronology (4 Aturan)

Fokus: Memastikan urutan kronologis tanggal masuk, tanggal kontrak, dan tanggal efektif mutasi/promosi masuk akal secara historis. *(Aturan lama #6 `Join date setelah tanggal snapshot` dan #11 `Join date lebih dari 1 hari sebelum hiring date` telah di-takeout per v1.2).*

| Kode & No | Nama Anomali | Prioritas | Kolom BigQuery | Logika Deteksi (Kondisi Terjaring Anomali) | Standar Parameter Seharusnya | Tindak Lanjut Tim SM |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **A02 — #6** (`R07`) | Join date sebelum 1970 | `HIGH` | `join_date` | `join_date IS NOT NULL AND join_date < DATE '1970-01-01'` *(di luar sentinel `1900-01-01`)* | `join_date >= '1970-01-01'` | Koreksi tahun bergabung yang salah ketik. |
| **A02 — #7** (`R08`) | End of contract sebelum join date | `URGENT` (`CRITICAL`) | `end_of_contract`, `join_date` | `end_of_contract IS NOT NULL AND join_date IS NOT NULL AND end_of_contract < join_date` | `end_of_contract > join_date` | Perbaiki kesalahan input tahun pada *End of Contract* atau *Join Date*. |
| **A02 — #8** (`R09`) | Tanggal posisi, promosi, atau rotasi di masa depan | `MEDIUM` | `start_date_in_current_position`, `last_promotion_date`, `last_rotation_date` | `start_date_in_current_position > snap_date OR last_promotion_date > snap_date OR last_rotation_date > snap_date` | Tanggal efektif jabatan/promosi/rotasi `<= snap_date`. | Pastikan apakah SK berlaku di masa depan atau salah ketik tahun efektif. |
| **A02 — #9** (`R10`) | Promosi/rotasi sebelum hiring date | `HIGH` | `last_promotion_date`, `last_rotation_date`, `hiring_date` | `(last_promotion_date < hiring_date) OR (last_rotation_date < hiring_date)` | Tanggal promosi/rotasi `>= hiring_date`. | Perbaiki tanggal riwayat promosi/rotasi atau sesuaikan `hiring_date`. |

---

### Kategori `A03` — Usia & Tanggal Lahir (3 Aturan)

Fokus: Memastikan kelengkapan tanggal lahir dan kepatuhan terhadap batas usia kerja.

| Kode & No | Nama Anomali | Prioritas | Kolom BigQuery | Logika Deteksi (Kondisi Terjaring Anomali) | Standar Parameter Seharusnya | Tindak Lanjut Tim SM |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **A03 — #10** (`R12`) | Tanggal lahir kosong | `MEDIUM` | `date_of_birth` | `date_of_birth IS NULL` *(termasuk jika di SAP bernilai `1900-01-01`)* | `date_of_birth` wajib terisi sesuai KTP. | Lengkapi tanggal lahir dari dokumen KTP/KK karyawan. |
| **A03 — #11** (`R13`) | Usia di bawah 17 atau di atas 70 | `HIGH` | `date_of_birth`, `snap_date` | `date_of_birth IS NOT NULL AND (DATE_DIFF(snap_date, date_of_birth, YEAR) < 17 OR DATE_DIFF(snap_date, date_of_birth, YEAR) > 70)` | Usia karyawan aktif berada pada rentang `17 s/d 70 tahun`. | Cek tahun lahir yang salah ketik (misal tahun lahir tertulis tahun masuk kerja) atau status penugasan komisaris/advisor. |
| **A03 — #12** (`R14`) | Usia saat join di bawah 16 | `URGENT` (`CRITICAL`) | `date_of_birth`, `join_date` | `date_of_birth IS NOT NULL AND join_date IS NOT NULL AND DATE_DIFF(join_date, date_of_birth, YEAR) < 16` | Usia saat pertama bergabung `>= 16 tahun`. | Koreksi tahun lahir atau tahun `join_date`. |

---

### Kategori `A04` — Duplikasi Identitas (3 Aturan)

Fokus: Mendeteksi duplikasi nomor induk karyawan, orang yang sama memiliki 2 NIK aktif sekaligus, atau pemakaian email bersama.

| Kode & No | Nama Anomali | Prioritas | Kolom BigQuery | Logika Deteksi (Kondisi Terjaring Anomali) | Standar Parameter Seharusnya | Tindak Lanjut Tim SM |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **A04 — #13** (`R15`) | NIK dobel di antara karyawan aktif | `URGENT` (`CRITICAL`) | `personnel_number`, `submission_date` | `COUNT(*) OVER (PARTITION BY snap_key, personnel_number) > 1` | 1 `personnel_number` hanya boleh muncul 1 baris pada snapshot aktif. | Bersihkan/deduplikasi baris ganda pada NIK tersebut. |
| **A04 — #14** (`R16`) | Nama dan tanggal lahir sama, NIK beda | `HIGH` | `employee_name`, `date_of_birth`, `personnel_number` | `date_of_birth IS NOT NULL AND COUNT(DISTINCT personnel_number) OVER (PARTITION BY snap_key, LOWER(TRIM(employee_name)), date_of_birth) > 1` | 1 individu tidak terdaftar aktif pada 2 NIK berbeda secara bersamaan. | Cek apakah karyawan pindah PT/rehire dengan NIK baru tetapi NIK lama belum dinonaktifkan. |
| **A04 — #15** (`R17`) | Email kantor dipakai lebih dari satu NIK | `MEDIUM` | `office_email`, `personnel_number` | `office_email IS VALID AND COUNT(DISTINCT personnel_number) OVER (PARTITION BY snap_key, LOWER(TRIM(office_email))) > 1` | 1 alamat `office_email` dimiliki oleh 1 NIK aktif. | Tertibkan pemakaian email bersama atau cabut email dari NIK lama karyawan mutasi. |

---

### Kategori `A05` — Struktur Organisasi & Sinkronisasi Exit (4 Aturan)

Fokus: Memastikan setiap karyawan memiliki atasan langsung yang aktif (untuk kelancaran *approval workflow*) serta memastikan karyawan yang sudah keluar di `p_exit_employee` tidak masih berstatus aktif.

| Kode & No | Nama Anomali | Prioritas | Kolom BigQuery | Logika Deteksi (Kondisi Terjaring Anomali) | Standar Parameter Seharusnya | Tindak Lanjut Tim SM |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **A05 — #16** (`R18`) | Atasan sama dengan diri sendiri, kecuali C-level | `HIGH` | `supervisor_nik`, `personnel_number`, `c_level` | `supervisor_nik = personnel_number AND UPPER(TRIM(COALESCE(c_level, 'NO'))) NOT IN ('Y', 'YES')` | `supervisor_nik != personnel_number` untuk non C-level. | Ubah NIK atasan langsung ke pejabat satu level di atasnya. |
| **A05 — #17** (`R19`) | Atasan tidak aktif atau tidak ada di data | `HIGH` | `supervisor_nik`, `personnel_number` | `supervisor_nik` terisi, tetapi tidak ditemukan di daftar `personnel_number` karyawan aktif pada snapshot berjalan (`LEFT JOIN active_niks IS NULL`). | `supervisor_nik` harus terdaftar sebagai karyawan aktif. | *Remap* atasan langsung ke pejabat baru yang aktif menggantikan atasan yang sudah resign/mutasi. |
| **A05 — #18** (`R20`) | Atasan kosong | `MEDIUM` | `supervisor_nik` | `supervisor_nik IS NULL OR TRIM(supervisor_nik) IN ('', '-', '0', '00000000', 'NULL', 'null')` | `supervisor_nik` wajib terisi. | Lengkapi NIK atasan langsung sesuai struktur organisasi. |
| **A05 — #19** (`R27`) *(Aturan Baru)* | Karyawan sudah ada di `p_exit_employee` tapi masih aktif | `URGENT` (`CRITICAL`) | `personnel_number`, `hiring_date`, `last_working_date`, tabel `dw_demography.p_exit_employee` | Terdaftar di `p_exit_employee` (diambil riwayat exit terakhir via `ROW_NUMBER()`) **DAN** bukan kasus rehire (`hiring_date <= COALESCE(exit_lwd, exit_action_date)`), **ATAU** memiliki `last_working_date < snap_date` di tabel master. | Karyawan yang sudah melewati tanggal keluar wajib berstatus Non-Aktif. | Segera proses *termination/inactive* agar tidak terjadi kesalahan payroll atau kebocoran akses. |

---

### Kategori `A06` — Field Kosong & Validasi Nilai (9 Aturan)

Fokus: Kelengkapan atribut wajib master data karyawan dan validasi keselarasan *grading* (`PS Level` vs `Layer`).

| Kode & No | Nama Anomali | Prioritas | Kolom BigQuery | Logika Deteksi (Kondisi Terjaring Anomali) | Standar Parameter Seharusnya | Tindak Lanjut Tim SM |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **A06 — #20** (`R21`) | Gender kosong | `LOW` | `gender` | `gender IS NULL OR TRIM(gender) IN ('', '-', 'NULL', 'null')` | `gender` wajib terisi. | Lengkapi jenis kelamin sesuai KTP. |
| **A06 — #21** (`R22`) | Layer kosong | `MEDIUM` | `layer` | `layer IS NULL OR TRIM(layer) IN ('', '-', 'NULL', 'null')` | `layer` organisasi wajib terisi. | Lengkapi informasi Layer jabatan karyawan. |
| **A06 — #22** (`R23`) | PS level kosong | `HIGH` | `ps_level` | `ps_level IS NULL OR TRIM(ps_level) IN ('', '-', 'NULL', 'null')` | `ps_level` wajib terisi. | Lengkapi golongan / PS Level sesuai SK terakhir. |
| **A06 — #23** (`R24`) | Posisi kosong | `HIGH` | `position_name` | `position_name IS NULL OR TRIM(position_name) IN ('', '-', 'NULL', 'null')` | `position_name` wajib terisi. | Lengkapi nama jabatan/posisi karyawan. |
| **A06 — #24** (`R25`) | Email kantor kosong atau tidak valid (tidak ada `"@"`) | `MEDIUM` | `office_email` | `office_email IS NULL OR TRIM(office_email) IN ('', '-', 'NULL', 'null') OR STRPOS(office_email, '@') = 0` | Alamat email kantor terisi dan mengandung karakter `@`. | Perbaiki format penulisan email atau lengkapi alamat email resmi. |
| **A06 — #25** (`R26`) | Data source kosong | `LOW` | `data_source` | `data_source IS NULL OR TRIM(data_source) IN ('', '-', 'NULL', 'null')` | `data_source` wajib terisi (`SAP`, `BU_MANUAL`, `DARWINBOX`, dll.). | Pastikan pipeline ETL mencantumkan asal sumber sistem. |
| **A06 — #26** (`R28`) *(Aturan Baru)* | PS level tidak sesuai dengan layer | `HIGH` | `ps_level`, `ps_level_alignment`, `layer`, `layer_alignment` | `ps_level IS NOT NULL AND ps_level_alignment IS NOT NULL AND LOWER(TRIM(ps_level)) != LOWER(TRIM(ps_level_alignment))` | Nilai `ps_level` karyawan sesuai dengan standar `ps_level_alignment` pada layer jabatannya. | Sinkronkan kembali kesesuaian antara PS Level dan Layer organisasi. |
| **A06 — #27** (`R29`) *(Aturan Baru)* | C-level atau critical position berisi nilai di luar Y/N | `MEDIUM` | `c_level`, `critical_position` | Nilai `c_level` atau `critical_position` tidak termasuk dalam himpunan standar `('Y', 'N', 'YES', 'NO', '')`. | Hanya berisi flag boolean standar (`Y`/`N` atau `YES`/`NO`). | Normalisasi nilai kolom agar seragam. |
| **A06 — #28** (`R30`) *(Aturan Baru)* | Nationality kosong | `LOW` | `nationality` | `nationality IS NULL OR TRIM(nationality) IN ('', '-', 'NULL', 'null')` | Kewarganegaraan (`nationality`) wajib terisi. | Lengkapi data kewarganegaraan karyawan (WNI/WNA). |

---

## 4. Logika Perbandingan Bulanan (Month-over-Month Resolution)

Untuk memantau progres perbaikan data oleh tim SM dari bulan ke bulan (`Periode Berjalan M` vs `Periode Bulan Lalu M-1`):
1. **Masih Aktif (Carry-over):** Pasangan `(personnel_number, rule_id)` yang terdeteksi di bulan `M-1` dan masih muncul di bulan `M`.
2. **Temuan Baru Bulan Ini (New Anomaly):** Pasangan `(personnel_number, rule_id)` yang baru muncul di bulan `M` (tidak ada di `M-1`).
3. **Sudah Diperbaiki (Resolved ✓):** Pasangan `(personnel_number, rule_id)` yang ada di bulan `M-1`, namun **sudah tidak lagi terjaring anomali** pada snapshot bulan `M`.

---

## 5. Mapping PIC SM & Pembedaan Treatment Sumber Data (`SAP` vs `Non-SAP`)

### 5.1 Sumber Data Kolom `PIC SM`
Kolom **`PIC SM`** pada tabel detail dan file unduhan Excel **tidak lagi mengambil kolom `hrbp_name` dari BigQuery** (yang berisi nama HRBP bisnis unit seperti *Putu Gde Wibawa*), melainkan dipetakan otomatis berdasarkan `company_code` dan `company_name` mengacu pada tab **`Mapping PIC`** di Google Spreadsheet Master (`1OuXq9g48pthKwplwGe96QMc3Ol_coa0yrzE_Se-R4hk`):
- Contoh: `5905 - AB SINARMAS MULTIFINANCE` (seperti karyawan *Bambang Hermansyah*, NIK `1011226`) dipetakan ke **`Bunga`**.
- Daftar PIC SM resmi: **`Bunga`**, **`Era`**, **`Via`**, **`Hilda`**.

### 5.2 Pembedaan Treatment Sumber Data (`data_source`: `SAP` vs `BU_MANUAL` / Non-SAP)
Berdasarkan kolom `data_source` pada tabel `dw_data_quality.p_master_employee_data_dq`, dashboard memisahkan anomali ke dalam **2 Card Treatment** dan menyediakan filter khusus (`Sumber Data (Treatment)`):
1. **Data SAP — Eksekusi Langsung di SAP (`data_source = 'SAP'`)**
   - **Jumlah Temuan (Snapshot `20261005`):** `5.632` temuan anomali (`3.638` NIK unik pada `25` entitas).
   - **Alur Treatment:** Perbaikan dilakukan langsung oleh **PIC SM** melalui transaksi SAP (`PA30` / `PA40` / `PPOME` / `PO13`).
2. **Data Non-SAP / BU Manual — Follow-up HR BU (`data_source = 'BU_MANUAL'`)**
   - **Jumlah Temuan (Snapshot `20261005`):** `33.548` temuan anomali (`10.025` NIK unik pada `57` entitas).
   - **Alur Treatment:** Perbaikan dilakukan dengan mengunduh daftar anomali Excel dan mengirimkan ke **HR Business Unit (BU)** untuk dikoreksi pada template upload bulanan Non-SAP.

---

## 6. Panduan Cara Update / Menambah Logic di Masa Depan

Apabila di kemudian hari tim BPM dan SM ingin mengubah syarat suatu aturan atau menambah aturan ke-31:

1. **Ubah Logika SQL BigQuery di Backend ([`server.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/server.js)):**
   - Buka fungsi `buildBqAnomalyQuery()` di [`server.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/server.js#L584-L760).
   - Cari kode rule terkait (misal `['R04']` atau `['R28']`) di dalam blok `ARRAY_CONCAT(...)`, lalu sesuaikan kondisi `IF(...)`-nya.
2. **Ubah Deskripsi / Label Tampilan di Frontend ([`js/anomaly-cockpit.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/js/anomaly-cockpit.js)):**
   - Buka array `RULES` di [`js/anomaly-cockpit.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/js/anomaly-cockpit.js#L55-L355) untuk mengubah nama aturan, tingkat prioritas (`severity`), atau teks rekomendasi tindak lanjut (`actionHint`).
   - Buka fungsi `buildLiveBqActualDetail()` di [`js/anomaly-cockpit.js`](file:///d:/Macbook/Cowork/24_Antigravity%20Google/07_SM%20Dashboard%202026%20Contract%20Eval/js/anomaly-cockpit.js#L1523-L1558) jika ingin menyesuaikan teks penjelasan pada kolom *"Kondisi Data Saat Ini"*.
3. **Build & Deploy ke Cloud Run Production:**
   ```powershell
   # 1. Update file standalone offline
   powershell -ExecutionPolicy Bypass -File .\bundle.ps1

   # 2. Build & Deploy ke Cloud Run (hris-292403)
   gcloud builds submit --tag gcr.io/hris-292403/contract-evaluation-monitoring:latest .
   gcloud run deploy contract-evaluation-monitoring `
     --image gcr.io/hris-292403/contract-evaluation-monitoring:latest `
     --region asia-southeast1 `
     --platform managed `
     --allow-unauthenticated
   ```

---

## 7. Riwayat Perubahan Dokumen (Changelog)

| Versi | Tanggal | Oleh | Ringkasan Perubahan |
| :---: | :--- | :--- | :--- |
| **v1.0** | 11 Nov 2026 | Tim SM & BPM | Rilis perdana 30 aturan deteksi anomali (`A01`–`A06`), normalisasi tanggal kosong SAP (`1900-01-01`), integrasi `LEFT JOIN` ke `dw_demography.p_exit_employee`, dan fitur unduh Excel per kategori. |
| **v1.1** | 12 Nov 2026 | Tim SM & BPM | Penambahan paginasi penuh (`10`, `100`, `1000`, `All`) untuk seluruh 39.180 baris anomali, tombol `Refresh BQ`, koreksi mapping `PIC SM` dari sheet `Mapping PIC` (`Bunga`, `Era`, `Via`, `Hilda`), serta penambahan Card & Filter Treatment Sumber Data (`SAP` vs `Non-SAP / BU_MANUAL`). |
| **v1.2** | 12 Nov 2026 | Tim SM & BPM | Penambahan Popup Detail Perusahaan & Pilar pada Card Sumber Data, takeout aturan `A02` `#6` (`Join date setelah tanggal snapshot` / `R06`) dan `#11` (`Join date lebih dari 1 hari sebelum hiring date` / `R11`), serta penomoran ulang berurutan `#1`–`#28` lintas `A01`–`A06`. |
