/**
 * Service Management Portal — Anomaly Detector Cockpit
 * Clean Look Category Cards (A01 - A06), Interactive Charts, Detail View & Excel Export
 */

window.AnomalyApp = (function () {
  'use strict';

  var CATEGORIES = [
    {
      code: 'A01',
      shortName: 'Kontrak',
      name: 'A01 — Kontrak',
      subtitle: 'Ketidaksesuaian status permanen, kontrak/probation, dan tanggal berakhir kontrak',
      color: '#2a78d6',
      bg: 'rgba(42,120,214,0.12)'
    },
    {
      code: 'A02',
      shortName: 'Tanggal',
      name: 'A02 — Tanggal',
      subtitle: 'Urutan tanggal join, hiring, akhir kontrak, dan mutasi/promosi yang tidak wajar',
      color: '#0ea5e9',
      bg: 'rgba(14,165,233,0.12)'
    },
    {
      code: 'A03',
      shortName: 'Usia',
      name: 'A03 — Usia',
      subtitle: 'Tanggal lahir belum terisi atau usia kerja di luar batas wajar (17–70 tahun)',
      color: '#f59e0b',
      bg: 'rgba(245,158,11,0.14)'
    },
    {
      code: 'A04',
      shortName: 'Duplikat',
      name: 'A04 — Duplikat',
      subtitle: 'NIK ganda pada karyawan aktif, nama & tanggal lahir kembar, atau email dipakai bersama',
      color: '#d03b3b',
      bg: 'rgba(208,59,59,0.12)'
    },
    {
      code: 'A05',
      shortName: 'Struktur',
      name: 'A05 — Struktur',
      subtitle: 'Data atasan langsung kosong/sudah resign, atau karyawan sudah keluar tapi masih aktif',
      color: '#8b5cf6',
      bg: 'rgba(139,92,246,0.12)'
    },
    {
      code: 'A06',
      shortName: 'Field Kosong',
      name: 'A06 — Field Kosong',
      subtitle: 'Data atribut wajib belum lengkap (Gender, Layer, PS Level, Posisi, Email, Nationality)',
      color: '#ec835a',
      bg: 'rgba(236,131,90,0.14)'
    }
  ];

  // 28 Rules (24 Utama + 4 Aturan Tambahan; R06 & R11 di-takeout dari A02) — Bahasa bisnis yang bersih & mudah dipahami
  var RULES = [
    // A01 Kontrak (1 - 5)
    {
      id: 'R01', num: 1, cat: 'A01', isNew: false,
      name: 'Permanent tapi ada end of contract',
      severity: 'MEDIUM',
      counts: { '2026-11': 478, '2026-10': 532, '2026-09': 590 },
      resolvedThisMonth: 62, newThisMonth: 8,
      expectedParam: 'Tanggal akhir kontrak dikosongkan untuk karyawan Permanent',
      actionHint: 'Hapus tanggal End of Contract karena karyawan sudah berstatus Permanent.'
    },
    {
      id: 'R02', num: 2, cat: 'A01', isNew: false,
      name: 'Kontrak/probation tanpa end of contract',
      severity: 'HIGH',
      counts: { '2026-11': 1493, '2026-10': 1610, '2026-09': 1745 },
      resolvedThisMonth: 145, newThisMonth: 28,
      expectedParam: 'Wajib memiliki tanggal berakhir kontrak / probation',
      actionHint: 'Lengkapi tanggal berakhir kontrak agar masuk ke jadwal pengingat evaluasi kontrak.'
    },
    {
      id: 'R03', num: 3, cat: 'A01', isNew: false,
      name: 'Kontrak sudah habis (sebelum tanggal snapshot) tapi masih aktif, untuk non-permanen',
      severity: 'CRITICAL',
      counts: { '2026-11': 117, '2026-10': 164, '2026-09': 198 },
      resolvedThisMonth: 61, newThisMonth: 14,
      expectedParam: 'Kontrak diperpanjang atau status karyawan dinonaktifkan',
      actionHint: 'Segera cek apakah dokumen perpanjangan belum diinput atau karyawan sebenarnya sudah keluar.'
    },
    {
      id: 'R04', num: 4, cat: 'A01', isNew: false,
      name: 'Probation lebih dari 6 bulan sejak join',
      severity: 'CRITICAL',
      counts: { '2026-11': 63, '2026-10': 79, '2026-09': 94 },
      resolvedThisMonth: 21, newThisMonth: 5,
      expectedParam: 'Masa probation maksimal 3–6 bulan sejak tanggal bergabung',
      actionHint: 'Pastikan hasil evaluasi probation sudah diproses dan ubah status menjadi Permanent.'
    },
    {
      id: 'R05', num: 5, cat: 'A01', isNew: false,
      name: 'Work contract kosong',
      severity: 'HIGH',
      counts: { '2026-11': 86, '2026-10': 104, '2026-09': 121 },
      resolvedThisMonth: 22, newThisMonth: 4,
      expectedParam: 'Status kontrak terisi (Permanent / Contract / Probation)',
      actionHint: 'Lengkapi jenis status kepegawaian pada data induk karyawan.'
    },

    // A02 Tanggal (6 - 9; aturan #6 & #11 sebelumnya di-takeout)
    {
      id: 'R07', num: 6, cat: 'A02', isNew: false,
      name: 'Join date sebelum 1970',
      severity: 'HIGH',
      counts: { '2026-11': 0, '2026-10': 0, '2026-09': 2 },
      resolvedThisMonth: 0, newThisMonth: 0,
      expectedParam: 'Tahun bergabung valid (di atas tahun 1970)',
      actionHint: 'Data sudah bersih (0 temuan).'
    },
    {
      id: 'R08', num: 7, cat: 'A02', isNew: false,
      name: 'End of contract sebelum join date',
      severity: 'CRITICAL',
      counts: { '2026-11': 3, '2026-10': 7, '2026-09': 9 },
      resolvedThisMonth: 4, newThisMonth: 0,
      expectedParam: 'Tanggal akhir kontrak harus setelah tanggal bergabung',
      actionHint: 'Perbaiki kesalahan pengetikan tahun pada tanggal berakhir kontrak atau tanggal masuk.'
    },
    {
      id: 'R09', num: 8, cat: 'A02', isNew: false,
      name: 'Tanggal posisi, promosi, atau rotasi di masa depan',
      severity: 'MEDIUM',
      counts: { '2026-11': 19, '2026-10': 14, '2026-09': 21 },
      resolvedThisMonth: 6, newThisMonth: 11,
      expectedParam: 'Tanggal efektif jabatan tidak melebihi hari ini',
      actionHint: 'Pastikan apakah SK memang berlaku bulan depan atau salah ketik tahun efektif.'
    },
    {
      id: 'R10', num: 9, cat: 'A02', isNew: false,
      name: 'Promosi/rotasi sebelum hiring date',
      severity: 'HIGH',
      counts: { '2026-11': 0, '2026-10': 1, '2026-09': 3 },
      resolvedThisMonth: 1, newThisMonth: 0,
      expectedParam: 'Tanggal promosi/rotasi harus setelah tanggal masuk',
      actionHint: 'Data sudah bersih (0 temuan).'
    },

    // A03 Usia (10 - 12)
    {
      id: 'R12', num: 10, cat: 'A03', isNew: false,
      name: 'Tanggal lahir kosong',
      severity: 'MEDIUM',
      counts: { '2026-11': 4066, '2026-10': 4310, '2026-09': 4580 },
      resolvedThisMonth: 264, newThisMonth: 20,
      expectedParam: 'Tanggal lahir wajib terisi sesuai KTP',
      actionHint: 'Lengkapi tanggal lahir dari dokumen KTP/KK karyawan.'
    },
    {
      id: 'R13', num: 11, cat: 'A03', isNew: false,
      name: 'Usia di bawah 17 atau di atas 70',
      severity: 'HIGH',
      counts: { '2026-11': 18, '2026-10': 23, '2026-09': 27 },
      resolvedThisMonth: 6, newThisMonth: 1,
      expectedParam: 'Usia karyawan aktif berada di rentang 17–70 tahun',
      actionHint: 'Periksa kemungkinan salah ketik tahun lahir (misal tertulis tahun 2015 atau 1945).'
    },
    {
      id: 'R14', num: 12, cat: 'A03', isNew: false,
      name: 'Usia saat join di bawah 16',
      severity: 'CRITICAL',
      counts: { '2026-11': 5, '2026-10': 8, '2026-09': 9 },
      resolvedThisMonth: 3, newThisMonth: 0,
      expectedParam: 'Usia saat pertama kali bergabung minimal 17 tahun',
      actionHint: 'Koreksi tahun lahir atau tahun mulai bekerja yang tidak sesuai.'
    },

    // A04 Duplikat (13 - 15)
    {
      id: 'R15', num: 13, cat: 'A04', isNew: false,
      name: 'NIK dobel di antara karyawan aktif',
      severity: 'CRITICAL',
      counts: { '2026-11': 1, '2026-10': 4, '2026-09': 6 },
      resolvedThisMonth: 3, newThisMonth: 0,
      expectedParam: '1 NIK hanya boleh dimiliki oleh 1 data karyawan aktif',
      actionHint: 'Prioritas Utama! Hapus atau gabungkan data ganda pada NIK tersebut.'
    },
    {
      id: 'R16', num: 14, cat: 'A04', isNew: false,
      name: 'Nama dan tanggal lahir sama, NIK beda',
      severity: 'HIGH',
      counts: { '2026-11': 26, '2026-10': 35, '2026-09': 41 },
      resolvedThisMonth: 11, newThisMonth: 2,
      expectedParam: 'Karyawan yang sama tidak terdaftar aktif di dua NIK berbeda',
      actionHint: 'Periksa apakah karyawan pindah PT/rehire dengan NIK baru tetapi NIK lama belum dinonaktifkan.'
    },
    {
      id: 'R17', num: 15, cat: 'A04', isNew: false,
      name: 'Email kantor dipakai lebih dari satu NIK',
      severity: 'MEDIUM',
      counts: { '2026-11': 1023, '2026-10': 1095, '2026-09': 1140 },
      resolvedThisMonth: 88, newThisMonth: 16,
      expectedParam: '1 alamat email kantor untuk 1 NIK aktif',
      actionHint: 'Tertibkan penggunaan email bersama atau hapus email pada NIK lama karyawan mutasi.'
    },

    // A05 Struktur (16 - 19)
    {
      id: 'R18', num: 16, cat: 'A05', isNew: false,
      name: 'Atasan sama dengan diri sendiri, kecuali C-level',
      severity: 'HIGH',
      counts: { '2026-11': 0, '2026-10': 2, '2026-09': 5 },
      resolvedThisMonth: 2, newThisMonth: 0,
      expectedParam: 'NIK atasan harus berbeda dengan NIK karyawan sendiri',
      actionHint: 'Data sudah bersih (0 temuan).'
    },
    {
      id: 'R19', num: 17, cat: 'A05', isNew: false,
      name: 'Atasan tidak aktif atau tidak ada di data',
      severity: 'HIGH',
      counts: { '2026-11': 2366, '2026-10': 2590, '2026-09': 2780 },
      resolvedThisMonth: 274, newThisMonth: 50,
      expectedParam: 'Atasan langsung harus berstatus karyawan aktif',
      actionHint: 'Pindahkan mapping atasan ke pejabat baru yang aktif agar persetujuan kontrak/cuti tidak terhambat.'
    },
    {
      id: 'R20', num: 18, cat: 'A05', isNew: false,
      name: 'Atasan kosong',
      severity: 'MEDIUM',
      counts: { '2026-11': 4630, '2026-10': 4890, '2026-09': 5120 },
      resolvedThisMonth: 310, newThisMonth: 50,
      expectedParam: 'Setiap karyawan wajib memiliki data atasan langsung',
      actionHint: 'Lengkapi NIK dan nama atasan langsung sesuai struktur organisasi terbaru.'
    },
    {
      id: 'R27', num: 19, cat: 'A05', isNew: true,
      name: 'Karyawan yang sudah ada di data keluar (p_exit_employee) tapi masih aktif',
      severity: 'CRITICAL',
      counts: { '2026-11': 42, '2026-10': 68, '2026-09': 85 },
      resolvedThisMonth: 31, newThisMonth: 5,
      expectedParam: 'Karyawan yang sudah keluar wajib berstatus Non-Aktif',
      actionHint: 'Segera nonaktifkan status karyawan agar tidak terjadi kesalahan payroll atau akses sistem.'
    },

    // A06 Field Kosong (20 - 28)
    {
      id: 'R21', num: 20, cat: 'A06', isNew: false,
      name: 'Gender kosong',
      severity: 'LOW',
      counts: { '2026-11': 4503, '2026-10': 4690, '2026-09': 4850 },
      resolvedThisMonth: 195, newThisMonth: 8,
      expectedParam: 'Jenis kelamin terisi (Laki-laki / Perempuan)',
      actionHint: 'Lengkapi data jenis kelamin sesuai identitas KTP.'
    },
    {
      id: 'R22', num: 21, cat: 'A06', isNew: false,
      name: 'Layer kosong',
      severity: 'MEDIUM',
      counts: { '2026-11': 596, '2026-10': 670, '2026-09': 740 },
      resolvedThisMonth: 89, newThisMonth: 15,
      expectedParam: 'Layer organisasi terisi (Layer 1 s/d Layer 6)',
      actionHint: 'Lengkapi informasi Layer sesuai struktur jabatan karyawan.'
    },
    {
      id: 'R23', num: 22, cat: 'A06', isNew: false,
      name: 'PS level kosong',
      severity: 'HIGH',
      counts: { '2026-11': 174, '2026-10': 215, '2026-09': 260 },
      resolvedThisMonth: 49, newThisMonth: 8,
      expectedParam: 'PS Level / Golongan wajib terisi',
      actionHint: 'Lengkapi PS Level karyawan sesuai SK pengangkatan/promosi terakhir.'
    },
    {
      id: 'R24', num: 23, cat: 'A06', isNew: false,
      name: 'Posisi kosong',
      severity: 'HIGH',
      counts: { '2026-11': 6, '2026-10': 14, '2026-09': 19 },
      resolvedThisMonth: 9, newThisMonth: 1,
      expectedParam: 'Nama jabatan/posisi wajib terisi',
      actionHint: 'Hanya 6 karyawan: segera lengkapi nama jabatan pada data karyawan.'
    },
    {
      id: 'R25', num: 24, cat: 'A06', isNew: false,
      name: 'Email kantor kosong atau tidak valid (tidak ada "@")',
      severity: 'MEDIUM',
      counts: { '2026-11': 4712, '2026-10': 4920, '2026-09': 5110 },
      resolvedThisMonth: 230, newThisMonth: 22,
      expectedParam: 'Alamat email kantor valid (mengandung karakter "@")',
      actionHint: 'Perbaiki penulisan email atau lengkapi alamat email resmi perusahaan.'
    },
    {
      id: 'R26', num: 25, cat: 'A06', isNew: false,
      name: 'Data source kosong',
      severity: 'LOW',
      counts: { '2026-11': 0, '2026-10': 0, '2026-09': 0 },
      resolvedThisMonth: 0, newThisMonth: 0,
      expectedParam: 'Sumber sistem asal terisi (SAP / Darwinbox)',
      actionHint: 'Data sudah bersih (0 temuan).'
    },
    {
      id: 'R28', num: 26, cat: 'A06', isNew: true,
      name: 'PS level tidak sesuai dengan layer',
      severity: 'HIGH',
      counts: { '2026-11': 184, '2026-10': 220, '2026-09': 248 },
      resolvedThisMonth: 44, newThisMonth: 8,
      expectedParam: 'PS Level sesuai dengan jenjang Layer jabatan',
      actionHint: 'Sesuaikan kembali keselarasan antara PS Level dan Layer jabatan.'
    },
    {
      id: 'R29', num: 27, cat: 'A06', isNew: true,
      name: 'C-level atau critical position berisi nilai di luar Y/N',
      severity: 'MEDIUM',
      counts: { '2026-11': 29, '2026-10': 47, '2026-09': 61 },
      resolvedThisMonth: 19, newThisMonth: 1,
      expectedParam: 'Hanya boleh berisi nilai "Y" atau "N"',
      actionHint: 'Seragamkan penulisan kolom C-Level dan Critical Position menjadi Y atau N.'
    },
    {
      id: 'R30', num: 28, cat: 'A06', isNew: true,
      name: 'Nationality kosong',
      severity: 'LOW',
      counts: { '2026-11': 312, '2026-10': 380, '2026-09': 435 },
      resolvedThisMonth: 72, newThisMonth: 4,
      expectedParam: 'Kewarganegaraan wajib terisi (WNI / WNA)',
      actionHint: 'Lengkapi data kewarganegaraan karyawan.'
    }
  ];

  var ENTITIES = [
    { company: 'PT. BORNEO INDOBARA', pillar: 'Resources', pic: 'Via' },
    { company: 'PT. BERAU COAL ENERGY TBK.', pillar: 'Resources', pic: 'Hilda' },
    { company: 'PT. ENERGI INDONESIA BERKARYA', pillar: 'Material Science', pic: 'Bunga' },
    { company: 'PT ASURANSI JIWA STARINVESTAMA', pillar: 'Financial Services', pic: 'Bunga' },
    { company: 'PT. SUMBER DAYA PEMBANGUNAN', pillar: 'Material Science', pic: 'Era' },
    { company: 'PT. HUTAN RINDANG BANUA', pillar: 'Investment & Portfolios', pic: 'Via' },
    { company: 'PT. SUBAGA MITRA SOLUSI', pillar: 'Investment & Portfolios', pic: 'Bunga' },
    { company: 'PT. SURYA TIMUR ALAM RAYA', pillar: 'Financial Services', pic: 'Era' },
    { company: 'PT. PASAR DANA PINJAMAN', pillar: 'Financial Services', pic: 'Era' },
    { company: 'PT. GOLDEN ENERGY MINES', pillar: 'Resources', pic: 'Via' },
    { company: 'PT. SEMESTA QUANTUM ETERNITI', pillar: 'Investment & Portfolios', pic: 'Hilda' },
    { company: 'PT. BARASENTOSA LESTARI', pillar: 'Resources', pic: 'Via' }
  ];

  var SAMPLE_NAMES = [
    'Hendrik Pratama Wijaya', 'Siti Rahmawati Putri', 'Budi Santoso Kurniawan', 'Dewi Anggraini Siregar',
    'Rizky Ramadhan Saputra', 'Nadia Maharani Kusuma', 'Arif Budiman Setiawan', 'Lestari Wulandari',
    'Fajar Nugroho Adi', 'Maya Puspita Sari', 'Dian Sastro Wardoyo', 'Bayu Eko Prasetyo',
    'Kartika Chandra Kirana', 'Ilham Maulana Yusuf', 'Putri Ayu Ningtyas', 'Dimas Aditya Permana',
    'Reza Rahadian Putra', 'Ayu Rosmalina', 'Taufik Hidayatullah', 'Vina Panduwinata',
    'Gunawan Wibisono', 'Rina Nosearti', 'Agus Harimurti', 'Surya Palohardjo',
    'Chandra Darusman', 'Melly Goeslawati', 'Andika Perkasa Putra', 'Retno Marsudiwati',
    'Lukman Hakim Saifuddin', 'Puan Maharani Putri'
  ];

  var sampleEmployees = [];
  var activeRuleId = '';
  var currentPeriod = '2026-11';
  var charts = {};

  function getPrevPeriod(period) {
    if (period === '2026-11') return '2026-10';
    if (period === '2026-10') return '2026-09';
    return '2026-08';
  }

  function buildActualAnomalyDetail(rule, idx, ent) {
    switch (rule.id) {
      case 'R01': return 'Status: Permanent, tetapi End of Contract tertulis 30-0' + ((idx % 8) + 1) + '-2026';
      case 'R02': return 'Status: ' + (idx % 2 === 0 ? 'Contract' : 'Probation') + ', tetapi End of Contract Kosong';
      case 'R03': return 'Kontrak berakhir 15-0' + ((idx % 9) + 1) + '-2026 (Lewat jatuh tempo), status masih Aktif';
      case 'R04': return 'Status masih Probation sejak 10-02-2026 (Sudah 9 bulan)';
      case 'R05': return 'Kolom Work Contract Kosong (Belum diisi)';
      case 'R06': return 'Join Date tertulis 01-12-2026 (Melewati tanggal snapshot)';
      case 'R08': return 'Join Date 01-06-2025, tetapi End of Contract 01-06-2024';
      case 'R09': return 'Tanggal efektif promosi tertulis 01-01-2027 (Masa depan)';
      case 'R11': return 'Join Date 01-03-2021, sedangkan Hiring Date 01-01-2024 (Selisih > 1 hari)';
      case 'R12': return 'Kolom Tanggal Lahir Kosong';
      case 'R13': return 'Tanggal lahir tertulis ' + (idx % 2 === 0 ? '14-05-2012 (Usia 14 thn)' : '20-08-1951 (Usia 75 thn)');
      case 'R14': return 'Tanggal lahir 10-04-2011, Join Date 01-09-2025 (Usia saat masuk 14 thn)';
      case 'R15': return 'NIK 1008544 tercatat 2 kali sebagai karyawan aktif di ' + ent.company;
      case 'R16': return 'Nama & Tgl Lahir sama persis dengan NIK 100' + (4200 + idx) + ' (2 NIK Aktif)';
      case 'R17': return 'Email ops.site' + ((idx % 9) + 1) + '@sinarmas.co.id dipakai bersama oleh 4 NIK';
      case 'R19': return 'Atasan (NIK 100192' + (idx % 9) + ') sudah resign / tidak aktif';
      case 'R20': return 'Kolom Atasan Langsung Kosong';
      case 'R21': return 'Kolom Gender Kosong';
      case 'R22': return 'Kolom Layer Kosong (PS Level: 0' + ((idx % 7) + 1) + ')';
      case 'R23': return 'Kolom PS Level Kosong (Layer: Layer ' + ((idx % 4) + 2) + ')';
      case 'R24': return 'Kolom Nama Posisi/Jabatan Kosong';
      case 'R25': return (idx % 2 === 0 ? 'Kolom Email Kantor Kosong' : 'Format email salah: budi.santoso#company.com (Tanpa @)');
      case 'R27': return 'Tercatat keluar per 30-09-2026 di data Exit, tetapi status masih Aktif';
      case 'R28': return 'Jabatan Layer 2 (Dept Head), tetapi PS Level tercatat 02 (Staff)';
      case 'R29': return 'Kolom Critical Position berisi "' + (idx % 2 === 0 ? '0' : 'TIDAK') + '" (Di luar Y/N)';
      case 'R30': return 'Kolom Kewarganegaraan (Nationality) Kosong';
      default: return 'Data belum sesuai standar parameter';
    }
  }

  function generateSampleEmployees() {
    sampleEmployees = [];
    var seq = 1;
    RULES.forEach(function (rule) {
      var countNow = rule.counts['2026-11'] || 0;
      var activeSampleSize = countNow === 0 ? 0 : Math.min(countNow, Math.max(5, Math.min(14, Math.ceil(countNow / 75))));
      for (var i = 0; i < activeSampleSize; i++) {
        var ent = ENTITIES[(seq + i) % ENTITIES.length];
        var empName = SAMPLE_NAMES[(seq * 3 + i) % SAMPLE_NAMES.length];
        var nik = String(1002000 + (seq * 47) + i);
        var momState = (i === 0 && rule.newThisMonth > 0) ? 'New This Month' : 'Carry-over';
        var isSapSample = ((seq + i) % 3 !== 0);
        sampleEmployees.push({
          rowId: 'ANM-' + seq,
          nik: nik,
          name: empName,
          company: ent.company,
          pillar: ent.pillar,
          smPic: ent.pic,
          dataSource: isSapSample ? 'SAP' : 'NON_SAP',
          rawSource: isSapSample ? 'SAP' : 'BU_MANUAL',
          ruleId: rule.id,
          ruleNum: rule.num,
          ruleName: rule.name,
          catCode: rule.cat,
          isNewRule: rule.isNew,
          severity: rule.severity,
          momStatus: momState,
          actualValue: buildActualAnomalyDetail(rule, i, ent),
          expectedValue: rule.expectedParam,
          actionHint: rule.actionHint,
          totalNikInRule: countNow
        });
        seq++;
      }

      if (rule.resolvedThisMonth > 0) {
        for (var j = 0; j < 2; j++) {
          var entR = ENTITIES[(seq + j) % ENTITIES.length];
          var empNameR = SAMPLE_NAMES[(seq * 5 + j) % SAMPLE_NAMES.length];
          sampleEmployees.push({
            rowId: 'ANM-' + seq,
            nik: String(1009000 + (seq * 31) + j),
            name: empNameR,
            company: entR.company,
            pillar: entR.pillar,
            smPic: entR.pic,
            dataSource: 'SAP',
            rawSource: 'SAP',
            ruleId: rule.id,
            ruleNum: rule.num,
            ruleName: rule.name,
            catCode: rule.cat,
            isNewRule: rule.isNew,
            severity: rule.severity,
            momStatus: 'Resolved (Fixed)',
            actualValue: 'Sudah Diperbaiki (Sebelumnya: ' + buildActualAnomalyDetail(rule, j, entR) + ')',
            expectedValue: rule.expectedParam,
            actionHint: 'Selesai diperbaiki oleh tim SM.',
            totalNikInRule: countNow
          });
          seq++;
        }
      }
    });
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('id-ID');
  }

  function severityBadge(sev, count) {
    if (count === 0) return '<span class="badge b-good">BERSIH (0)</span>';
    if (sev === 'CRITICAL') return '<span class="badge b-critical">URGENT</span>';
    if (sev === 'HIGH') return '<span class="badge b-serious">HIGH</span>';
    if (sev === 'MEDIUM') return '<span class="badge b-warning">MEDIUM</span>';
    return '<span class="badge b-neutral">LOW</span>';
  }

  var hasLiveBqData = false;
  var dynamicRuleCounts = {};

  function normalizeSourceBucket(rawSrc) {
    var s = String(rawSrc || '').trim().toUpperCase();
    return s === 'SAP' ? 'SAP' : 'NON_SAP';
  }

  function recomputeDynamicRuleCounts() {
    dynamicRuleCounts = {};
    RULES.forEach(function (r) { dynamicRuleCounts[r.id] = 0; });
    if (!hasLiveBqData) return;

    var pillar = (document.getElementById('aPillar') ? document.getElementById('aPillar').value : '').toUpperCase();
    var smPic = document.getElementById('aSmPic') ? document.getElementById('aSmPic').value : '';
    var srcFilter = document.getElementById('aDataSource') ? document.getElementById('aDataSource').value : '';
    var momFilter = document.getElementById('aMomStatus') ? document.getElementById('aMomStatus').value : 'active';

    sampleEmployees.forEach(function (e) {
      if (pillar && String(e.pillar || '').toUpperCase() !== pillar) return;
      if (smPic && e.smPic !== smPic) return;
      if (srcFilter && e.dataSource !== srcFilter) return;
      if (momFilter === 'active' && e.momStatus === 'Resolved (Fixed)') return;
      if (momFilter === 'new' && e.momStatus !== 'New This Month') return;
      if (momFilter === 'resolved' && e.momStatus !== 'Resolved (Fixed)') return;
      dynamicRuleCounts[e.ruleId] = (dynamicRuleCounts[e.ruleId] || 0) + 1;
    });
  }

  function getRuleCount(r, periodKey) {
    var pk = periodKey || currentPeriod;
    if (hasLiveBqData && pk === '2026-11') {
      return dynamicRuleCounts[r.id] !== undefined ? dynamicRuleCounts[r.id] : (r.counts[pk] || 0);
    }
    return r.counts[pk] || 0;
  }

  function getScopeRules() {
    var scope = document.getElementById('aRuleScope') ? document.getElementById('aRuleScope').value : 'all';
    return RULES.filter(function (r) {
      if (scope === 'baseline26' && r.isNew) return false;
      if (scope === 'new4' && !r.isNew) return false;
      return true;
    });
  }

  function getFilteredRules() {
    var q = (document.getElementById('aSearch') ? document.getElementById('aSearch').value : '').trim().toLowerCase();
    var cat = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';

    return getScopeRules().filter(function (r) {
      if (cat && r.cat !== cat) return false;
      if (q) {
        var matchRule = r.id.toLowerCase().indexOf(q) !== -1 ||
                        r.name.toLowerCase().indexOf(q) !== -1 ||
                        r.cat.toLowerCase().indexOf(q) !== -1;
        var matchEmp = sampleEmployees.some(function (e) {
          return e.ruleId === r.id && (e.name.toLowerCase().indexOf(q) !== -1 || e.nik.indexOf(q) !== -1 || e.company.toLowerCase().indexOf(q) !== -1);
        });
        if (!matchRule && !matchEmp) return false;
      }
      return true;
    });
  }

  function getFilteredEmployees(filteredRules) {
    var q = (document.getElementById('aSearch') ? document.getElementById('aSearch').value : '').trim().toLowerCase();
    var pillar = (document.getElementById('aPillar') ? document.getElementById('aPillar').value : '').toUpperCase();
    var smPic = document.getElementById('aSmPic') ? document.getElementById('aSmPic').value : '';
    var srcFilter = document.getElementById('aDataSource') ? document.getElementById('aDataSource').value : '';
    var momFilter = document.getElementById('aMomStatus') ? document.getElementById('aMomStatus').value : 'active';

    var allowedRuleIds = {};
    filteredRules.forEach(function (r) { allowedRuleIds[r.id] = true; });

    return sampleEmployees.filter(function (e) {
      if (!allowedRuleIds[e.ruleId]) return false;
      if (activeRuleId && e.ruleId !== activeRuleId) return false;
      if (pillar && String(e.pillar || '').toUpperCase() !== pillar) return false;
      if (smPic && e.smPic !== smPic) return false;
      if (srcFilter && e.dataSource !== srcFilter) return false;

      if (momFilter === 'active' && e.momStatus === 'Resolved (Fixed)') return false;
      if (momFilter === 'new' && e.momStatus !== 'New This Month') return false;
      if (momFilter === 'resolved' && e.momStatus !== 'Resolved (Fixed)') return false;

      if (q) {
        var hay = (e.nik + ' ' + e.name + ' ' + e.company + ' ' + e.ruleId + ' ' + e.ruleName + ' ' + e.actualValue + ' ' + e.smPic).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  // -------------------------------------------------------------
  // Excel (.csv with UTF-8 BOM for Microsoft Excel) Exporter
  // -------------------------------------------------------------
  function csvEscape(val) {
    var s = String(val === null || val === undefined ? '' : val);
    if (s.indexOf('"') !== -1 || s.indexOf(',') !== -1 || s.indexOf('\n') !== -1 || s.indexOf(';') !== -1) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function downloadExcelForCategory(catCode, specificRuleId, overrideSource) {
    var scopeRules = getScopeRules();
    var targetRules = scopeRules.filter(function (r) {
      if (specificRuleId) return r.id === specificRuleId;
      if (catCode) return r.cat === catCode;
      return true;
    });

    var allowedMap = {};
    targetRules.forEach(function (r) { allowedMap[r.id] = r; });

    var pillar = (document.getElementById('aPillar') ? document.getElementById('aPillar').value : '').toUpperCase();
    var smPic = document.getElementById('aSmPic') ? document.getElementById('aSmPic').value : '';
    var srcFilter = overrideSource !== undefined ? overrideSource : (document.getElementById('aDataSource') ? document.getElementById('aDataSource').value : '');
    var momFilter = document.getElementById('aMomStatus') ? document.getElementById('aMomStatus').value : 'active';

    var rowsToExport = sampleEmployees.filter(function (e) {
      if (!allowedMap[e.ruleId]) return false;
      if (pillar && String(e.pillar || '').toUpperCase() !== pillar) return false;
      if (smPic && e.smPic !== smPic) return false;
      if (srcFilter && e.dataSource !== srcFilter) return false;
      if (momFilter === 'active' && e.momStatus === 'Resolved (Fixed)') return false;
      if (momFilter === 'new' && e.momStatus !== 'New This Month') return false;
      if (momFilter === 'resolved' && e.momStatus !== 'Resolved (Fixed)') return false;
      return true;
    });

    var prevPeriod = getPrevPeriod(currentPeriod);
    var lines = [];

    // Bagian 1: Ringkasan Kategori & Item Anomali
    var srcLabel = srcFilter === 'SAP' ? ' [DATA SAP]' : (srcFilter === 'NON_SAP' ? ' [DATA NON-SAP / BU MANUAL]' : '');
    var titleLabel = (specificRuleId
      ? ('ITEM ' + specificRuleId)
      : (catCode ? ('KATEGORI ' + catCode) : 'SEMUA KATEGORI (A01 - A06)')) + srcLabel;

    lines.push(['LAPORAN TEMUAN ANOMALI DATA KARYAWAN — ' + titleLabel]);
    lines.push(['Periode Snapshot', currentPeriod, 'Sumber Data', srcFilter || 'Semua (SAP & Non-SAP)', 'Tanggal Unduh', new Date().toISOString().slice(0, 10)]);
    lines.push([]);
    lines.push(['RINGKASAN ITEM ANOMALI']);
    lines.push(['Kode Kategori', 'No Item', 'Nama Anomali', 'Prioritas', 'Jumlah NIK (' + currentPeriod + ')', 'Jumlah Bulan Lalu (' + prevPeriod + ')', 'Sudah Diperbaiki Bulan Ini', 'Standar Parameter Seharusnya']);

    targetRules.forEach(function (r) {
      var cNow = getRuleCount(r, currentPeriod);
      var cPrev = r.counts[prevPeriod] || 0;
      lines.push([
        r.cat,
        '#' + r.num,
        r.name,
        r.severity,
        cNow,
        cPrev,
        r.resolvedThisMonth,
        r.expectedParam
      ]);
    });

    lines.push([]);
    lines.push(['DETAIL DATA KARYAWAN TERDAMPAK']);
    lines.push(['Sumber Data (SAP / Non-SAP)', 'Kategori', 'No Item', 'Nama Anomali', 'Prioritas', 'Status Perbaikan', 'NIK', 'Nama Karyawan', 'Perusahaan / Entitas', 'Pillar', 'Kondisi Data Saat Ini', 'Seharusnya (Standar)', 'Rekomendasi Tindak Lanjut SM', 'PIC SM']);

    rowsToExport.forEach(function (e) {
      lines.push([
        e.dataSource === 'SAP' ? 'SAP' : ('Non-SAP (' + (e.rawSource || 'BU_MANUAL') + ')'),
        e.catCode,
        '#' + e.ruleNum,
        e.ruleName,
        e.severity,
        e.momStatus,
        e.nik,
        e.name,
        e.company,
        e.pillar,
        e.actualValue,
        e.expectedValue,
        e.actionHint,
        e.smPic
      ]);
    });

    var csvContent = '\uFEFF' + lines.map(function (row) {
      return row.map(csvEscape).join(',');
    }).join('\r\n');

    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var fileSuffix = (specificRuleId ? specificRuleId : (catCode ? catCode : 'All_Categories_A01_A06')) + (srcFilter ? ('_' + srcFilter) : '');
    a.href = url;
    a.download = 'SM_Anomaly_Report_' + fileSuffix + '_' + currentPeriod + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // -------------------------------------------------------------
  // Render Top Data Source Treatment Cards (SAP vs Non-SAP)
  // -------------------------------------------------------------
  function renderSourceTreatmentCards() {
    var srcRowEl = document.getElementById('anomalySourceRow');
    if (!srcRowEl) return;

    var scopeRules = getScopeRules();
    var selectedCat = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
    var pillar = (document.getElementById('aPillar') ? document.getElementById('aPillar').value : '').toUpperCase();
    var smPic = document.getElementById('aSmPic') ? document.getElementById('aSmPic').value : '';
    var srcFilter = document.getElementById('aDataSource') ? document.getElementById('aDataSource').value : '';
    var momFilter = document.getElementById('aMomStatus') ? document.getElementById('aMomStatus').value : 'active';

    var allowedRules = {};
    scopeRules.forEach(function (r) {
      if (!selectedCat || r.cat === selectedCat) {
        if (!activeRuleId || r.id === activeRuleId) {
          allowedRules[r.id] = true;
        }
      }
    });

    var sapCount = 0;
    var nonSapCount = 0;

    sampleEmployees.forEach(function (e) {
      if (!allowedRules[e.ruleId]) return;
      if (pillar && String(e.pillar || '').toUpperCase() !== pillar) return;
      if (smPic && e.smPic !== smPic) return;
      if (momFilter === 'active' && e.momStatus === 'Resolved (Fixed)') return;
      if (momFilter === 'new' && e.momStatus !== 'New This Month') return;
      if (momFilter === 'resolved' && e.momStatus !== 'Resolved (Fixed)') return;
      if (e.dataSource === 'SAP') sapCount++;
      else nonSapCount++;
    });

    var totalAll = sapCount + nonSapCount;
    var sapPct = totalAll > 0 ? Math.round((sapCount / totalAll) * 100) : 0;
    var nonSapPct = totalAll > 0 ? (100 - sapPct) : 0;

    var html = '' +
      '<div class="source-kpi-card' + (srcFilter === '' ? ' active' : '') + '" data-src-card="" style="--src-c:#0f766e; --src-bg:rgba(15,118,110,0.12);" title="Klik untuk menampilkan Semua Sumber Data (SAP & Non-SAP)">' +
        '<div class="source-kpi-left">' +
          '<div class="source-kpi-top">' +
            '<span class="source-kpi-badge">ALL SOURCES</span>' +
            '<span class="source-kpi-title">Semua Sumber Data (SAP + Non-SAP)</span>' +
          '</div>' +
          '<div class="source-kpi-desc">Gabungan seluruh temuan dari sistem SAP HCM &amp; laporan manual BU</div>' +
          '<div class="src-click-hint">Klik untuk lihat detail Perusahaan &amp; Pilar &rsaquo;</div>' +
        '</div>' +
        '<div class="source-kpi-right">' +
          '<div class="source-kpi-num">' + fmtNum(totalAll) + '</div>' +
          '<div class="source-kpi-pct">100% Populasi</div>' +
        '</div>' +
      '</div>' +

      '<div class="source-kpi-card' + (srcFilter === 'SAP' ? ' active' : '') + '" data-src-card="SAP" style="--src-c:#2563eb; --src-bg:rgba(37,99,235,0.12);" title="Klik untuk fokus pada Data SAP (Treatment langsung oleh Tim SM)">' +
        '<div class="source-kpi-left">' +
          '<div class="source-kpi-top">' +
            '<span class="source-kpi-badge">FLAG: SAP</span>' +
            '<span class="source-kpi-title">Data SAP (Treatment Tim SM)</span>' +
          '</div>' +
          '<div class="source-kpi-desc"><b>Treatment:</b> Perbaikan langsung di SAP HCM (PA30/OM) oleh PIC SM (Bunga, Era, Via, Hilda)</div>' +
          '<div class="src-click-hint">Klik untuk lihat detail Perusahaan &amp; Pilar &rsaquo;</div>' +
        '</div>' +
        '<div class="source-kpi-right">' +
          '<div class="source-kpi-num">' + fmtNum(sapCount) + '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span class="source-kpi-pct">' + sapPct + '%</span>' +
            '<button type="button" class="cat-kpi-dl" data-dl-src="SAP" title="Download Excel khusus Data SAP">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
              'Excel SAP' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="source-kpi-card' + (srcFilter === 'NON_SAP' ? ' active' : '') + '" data-src-card="NON_SAP" style="--src-c:#d97706; --src-bg:rgba(217,119,6,0.12);" title="Klik untuk fokus pada Data Non-SAP / BU Manual (Treatment koordinasi HR BU)">' +
        '<div class="source-kpi-left">' +
          '<div class="source-kpi-top">' +
            '<span class="source-kpi-badge">FLAG: NON-SAP (BU_MANUAL)</span>' +
            '<span class="source-kpi-title">Data Non-SAP (Treatment HR BU)</span>' +
          '</div>' +
          '<div class="source-kpi-desc"><b>Treatment:</b> Follow-up &amp; pembaruan template data manual melalui tim HR masing-masing BU</div>' +
          '<div class="src-click-hint">Klik untuk lihat detail Perusahaan &amp; Pilar &rsaquo;</div>' +
        '</div>' +
        '<div class="source-kpi-right">' +
          '<div class="source-kpi-num">' + fmtNum(nonSapCount) + '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span class="source-kpi-pct">' + nonSapPct + '%</span>' +
            '<button type="button" class="cat-kpi-dl" data-dl-src="NON_SAP" title="Download Excel khusus Data Non-SAP">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
              'Excel Non-SAP' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    srcRowEl.innerHTML = html;
  }

  // -------------------------------------------------------------
  // Popup Modal: Breakdown Perusahaan & Pilar dari Sumber Data
  // -------------------------------------------------------------
  var activeSourceModalKey = '';
  var sourceModalCompaniesCache = [];
  var sourceModalTotalCache = 0;

  function escHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderSourceModalCompanyTable() {
    var tbody = document.getElementById('sourceModalCompBody');
    var countEl = document.getElementById('sourceModalCompCount');
    var searchEl = document.getElementById('sourceModalSearch');
    if (!tbody) return;

    var q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    var rows = sourceModalCompaniesCache.filter(function (c) {
      if (!q) return true;
      var hay = (c.company + ' ' + c.companyCode + ' ' + c.pillar + ' ' + c.picsLabel + ' ' + c.rawSource).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (countEl) countEl.textContent = fmtNum(rows.length);

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:26px;color:var(--text-muted);">Tidak ada perusahaan yang cocok dengan pencarian "' + escHtml(q) + '".</td></tr>';
      return;
    }

    var totalForPct = Math.max(1, sourceModalTotalCache);
    var html = '';
    rows.forEach(function (c, idx) {
      var pct = Math.max(1, Math.round((c.anomalies / totalForPct) * 100));
      var exactPct = ((c.anomalies / totalForPct) * 100).toFixed(1);
      var srcTag = c.dataSource === 'NON_SAP'
        ? '<span class="tag-src nonsap">NON-SAP</span>'
        : '<span class="tag-src sap">SAP</span>';
      var codeSub = c.companyCode ? ('Kode: ' + escHtml(c.companyCode)) : (c.dataSource === 'SAP' ? 'SAP HCM' : 'Manual Upload');

      html += '<tr data-modal-company="' + escHtml(c.company) + '" title="Klik untuk memfilter tabel detail ke ' + escHtml(c.company) + '">' +
        '<td class="mono" style="text-align:center;color:var(--text-muted);">' + (idx + 1) + '</td>' +
        '<td>' +
          '<div class="cell-name">' + escHtml(c.company) + '</div>' +
          '<div class="cell-sub mono">' + codeSub + '</div>' +
        '</td>' +
        '<td><span style="font-weight:600;color:var(--text-secondary);">' + escHtml(c.pillar) + '</span></td>' +
        '<td>' + srcTag + '</td>' +
        '<td><b>' + escHtml(c.picsLabel) + '</b></td>' +
        '<td class="mono" style="text-align:right;font-weight:700;">' + fmtNum(c.nikCount) + '</td>' +
        '<td>' +
          '<div class="modal-anom-bar">' +
            '<div class="modal-mini-bar"><div style="width:' + pct + '%;"></div></div>' +
            '<span class="mono" style="font-weight:800;min-width:52px;text-align:right;">' + fmtNum(c.anomalies) + '</span>' +
            '<span class="mono" style="font-size:11px;color:var(--text-muted);min-width:42px;text-align:right;">(' + exactPct + '%)</span>' +
          '</div>' +
        '</td>' +
      '</tr>';
    });

    tbody.innerHTML = html;
  }

  function openSourceBreakdownModal(srcKey) {
    var modal = document.getElementById('sourceBreakdownModal');
    if (!modal) return;
    activeSourceModalKey = srcKey || '';

    var scopeRules = getScopeRules();
    var selectedCat = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
    var pillarFilter = (document.getElementById('aPillar') ? document.getElementById('aPillar').value : '').toUpperCase();
    var smPicFilter = document.getElementById('aSmPic') ? document.getElementById('aSmPic').value : '';
    var momFilter = document.getElementById('aMomStatus') ? document.getElementById('aMomStatus').value : 'active';

    var allowedRules = {};
    scopeRules.forEach(function (r) {
      if (!selectedCat || r.cat === selectedCat) {
        if (!activeRuleId || r.id === activeRuleId) {
          allowedRules[r.id] = true;
        }
      }
    });

    var pillarMap = {};
    var compMap = {};
    var uniqueNikAll = {};
    var totalAnomalies = 0;

    sampleEmployees.forEach(function (e) {
      if (!allowedRules[e.ruleId]) return;
      if (srcKey && e.dataSource !== srcKey) return;
      if (pillarFilter && String(e.pillar || '').toUpperCase() !== pillarFilter) return;
      if (smPicFilter && e.smPic !== smPicFilter) return;
      if (momFilter === 'active' && e.momStatus === 'Resolved (Fixed)') return;
      if (momFilter === 'new' && e.momStatus !== 'New This Month') return;
      if (momFilter === 'resolved' && e.momStatus !== 'Resolved (Fixed)') return;

      totalAnomalies++;
      var nikKey = String(e.nik || e.rowId || '');
      uniqueNikAll[nikKey] = true;

      var pilName = e.pillar || 'Unassigned';
      var compName = e.company || 'Unassigned';
      var compCode = e.companyCode || '';
      var ds = e.dataSource || 'SAP';

      if (!pillarMap[pilName]) {
        pillarMap[pilName] = { pillar: pilName, anomalies: 0, niks: {}, companies: {} };
      }
      pillarMap[pilName].anomalies++;
      pillarMap[pilName].niks[nikKey] = true;
      pillarMap[pilName].companies[compName] = true;

      var cKey = compName + '||' + pilName + '||' + ds;
      if (!compMap[cKey]) {
        compMap[cKey] = {
          company: compName,
          companyCode: compCode,
          pillar: pilName,
          dataSource: ds,
          rawSource: e.rawSource || ds,
          pics: {},
          niks: {},
          anomalies: 0
        };
      }
      if (!compMap[cKey].companyCode && compCode) compMap[cKey].companyCode = compCode;
      if (e.smPic && e.smPic !== '—') compMap[cKey].pics[e.smPic] = true;
      compMap[cKey].niks[nikKey] = true;
      compMap[cKey].anomalies++;
    });

    var pillarList = Object.keys(pillarMap).map(function (k) {
      var p = pillarMap[k];
      return {
        pillar: p.pillar,
        anomalies: p.anomalies,
        nikCount: Object.keys(p.niks).length,
        companyCount: Object.keys(p.companies).length
      };
    }).sort(function (a, b) { return b.anomalies - a.anomalies; });

    sourceModalCompaniesCache = Object.keys(compMap).map(function (k) {
      var c = compMap[k];
      var picKeys = Object.keys(c.pics).sort();
      return {
        company: c.company,
        companyCode: c.companyCode,
        pillar: c.pillar,
        dataSource: c.dataSource,
        rawSource: c.rawSource,
        picsLabel: picKeys.length ? picKeys.join(', ') : '—',
        nikCount: Object.keys(c.niks).length,
        anomalies: c.anomalies
      };
    }).sort(function (a, b) { return b.anomalies - a.anomalies; });
    sourceModalTotalCache = totalAnomalies;

    var metaCfg = srcKey === 'SAP'
      ? { badge: 'FLAG: SAP', title: 'Detail Perusahaan & Pilar — Data SAP (Treatment Tim SM)', color: '#2563eb', bg: 'rgba(37,99,235,0.12)', btnLabel: 'Download Excel SAP' }
      : (srcKey === 'NON_SAP'
        ? { badge: 'FLAG: NON-SAP (BU_MANUAL)', title: 'Detail Perusahaan & Pilar — Data Non-SAP (Treatment HR BU)', color: '#d97706', bg: 'rgba(217,119,6,0.12)', btnLabel: 'Download Excel Non-SAP' }
        : { badge: 'ALL SOURCES', title: 'Detail Perusahaan & Pilar — Semua Sumber Data (SAP + Non-SAP)', color: '#0f766e', bg: 'rgba(15,118,110,0.12)', btnLabel: 'Download Excel Semua' });

    var badgeEl = document.getElementById('sourceModalBadge');
    var titleEl = document.getElementById('sourceModalTitle');
    var subEl = document.getElementById('sourceModalSub');
    var btnDlLbl = document.getElementById('btnSourceModalExcelLabel');
    var searchEl = document.getElementById('sourceModalSearch');
    var pilGridEl = document.getElementById('sourceModalPillarGrid');

    if (badgeEl) {
      badgeEl.textContent = metaCfg.badge;
      badgeEl.style.color = metaCfg.color;
      badgeEl.style.background = metaCfg.bg;
    }
    if (titleEl) titleEl.textContent = metaCfg.title;
    if (subEl) {
      var activeNotes = [];
      if (selectedCat) activeNotes.push('Kategori ' + selectedCat);
      if (activeRuleId) activeNotes.push('Item ' + activeRuleId);
      if (smPicFilter) activeNotes.push('PIC SM: ' + smPicFilter);
      if (pillarFilter) activeNotes.push('Pillar: ' + pillarFilter);
      var noteSuffix = activeNotes.length ? (' · Filter aktif: ' + activeNotes.join(', ')) : '';
      subEl.innerHTML = 'Total <b>' + fmtNum(totalAnomalies) + '</b> temuan anomali &middot; <b>' + fmtNum(Object.keys(uniqueNikAll).length) + '</b> NIK unik &middot; <b>' + fmtNum(sourceModalCompaniesCache.length) + '</b> entitas PT &middot; <b>' + fmtNum(pillarList.length) + '</b> Pilar' + escHtml(noteSuffix);
    }
    if (btnDlLbl) btnDlLbl.textContent = metaCfg.btnLabel;
    if (searchEl) searchEl.value = '';

    if (pilGridEl) {
      if (!pillarList.length) {
        pilGridEl.innerHTML = '<div style="grid-column:1/-1;padding:12px;color:var(--text-muted);font-size:12px;">Tidak ada data pilar untuk cakupan filter saat ini.</div>';
      } else {
        var denom = Math.max(1, totalAnomalies);
        pilGridEl.innerHTML = pillarList.map(function (p) {
          var pct = ((p.anomalies / denom) * 100).toFixed(1);
          var barW = Math.max(4, Math.round((p.anomalies / denom) * 100));
          return '<div class="pillar-chip-card" data-modal-pillar="' + escHtml(p.pillar) + '" title="Klik untuk filter tabel bawah ke Pilar ' + escHtml(p.pillar) + '">' +
            '<div class="pillar-chip-top">' +
              '<span class="pillar-chip-name">' + escHtml(p.pillar) + '</span>' +
              '<span class="pillar-chip-pct">' + pct + '%</span>' +
            '</div>' +
            '<div class="pillar-chip-nums">' +
              '<span class="pillar-chip-val">' + fmtNum(p.anomalies) + '</span>' +
              '<span class="pillar-chip-meta">' + fmtNum(p.companyCount) + ' PT &middot; ' + fmtNum(p.nikCount) + ' NIK</span>' +
            '</div>' +
            '<div class="pillar-chip-bar"><div style="width:' + barW + '%;"></div></div>' +
          '</div>';
        }).join('');
      }
    }

    renderSourceModalCompanyTable();
    modal.hidden = false;
  }

  function closeSourceBreakdownModal() {
    var modal = document.getElementById('sourceBreakdownModal');
    if (modal) modal.hidden = true;
  }

  // -------------------------------------------------------------
  // Render 6 Top Category Cards (A01 - A06)
  // -------------------------------------------------------------
  function renderCategoryCards() {
    var kpiEl = document.getElementById('anomalyKpiRow');
    if (!kpiEl) return;

    var scopeRules = getScopeRules();
    var selectedCat = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
    var prevPeriod = getPrevPeriod(currentPeriod);

    var catTotals = {};
    var maxCatTotal = 1;

    CATEGORIES.forEach(function (c) {
      var rulesInCat = scopeRules.filter(function (r) { return r.cat === c.code; });
      var nowSum = 0;
      var prevSum = 0;
      rulesInCat.forEach(function (r) {
        nowSum += getRuleCount(r, currentPeriod);
        prevSum += (r.counts[prevPeriod] !== undefined ? r.counts[prevPeriod] : getRuleCount(r, currentPeriod));
      });
      catTotals[c.code] = { now: nowSum, prev: prevSum, ruleCount: rulesInCat.length };
      if (nowSum > maxCatTotal) maxCatTotal = nowSum;
    });

    var html = '';
    CATEGORIES.forEach(function (c) {
      var st = catTotals[c.code];
      var pctWidth = Math.max(6, Math.round((st.now / maxCatTotal) * 100));
      var diff = st.now - st.prev;
      var diffLabel = diff <= 0
        ? '<span style="color:var(--good);">↓ ' + fmtNum(Math.abs(diff)) + ' vs bln lalu</span>'
        : '<span style="color:var(--critical);">↑ +' + fmtNum(diff) + ' vs bln lalu</span>';
      var isAct = selectedCat === c.code ? ' active' : '';

      html += '' +
        '<div class="cat-kpi-card' + isAct + '" data-cat-card="' + c.code + '" style="--cat-c:' + c.color + '; --cat-bg:' + c.bg + ';" title="Klik untuk melihat detail ' + c.name + '">' +
          '<div>' +
            '<div class="cat-kpi-top">' +
              '<span class="cat-kpi-badge">' + c.code + '</span>' +
              '<button type="button" class="cat-kpi-dl" data-dl-cat="' + c.code + '" title="Download Excel Kategori ' + c.code + ' (' + c.shortName + ')">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
                'Excel' +
              '</button>' +
            '</div>' +
            '<div class="cat-kpi-title">' + c.shortName + '</div>' +
            '<div class="cat-kpi-num">' +
              '<span>' + fmtNum(st.now) + '</span>' +
              '<span class="cat-kpi-unit">NIK</span>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<div class="cat-kpi-bar"><div class="cat-kpi-bar-fill" style="width:' + pctWidth + '%;"></div></div>' +
            '<div class="cat-kpi-foot">' +
              '<span>' + st.ruleCount + ' aturan</span>' +
              diffLabel +
            '</div>' +
          '</div>' +
        '</div>';
    });

    kpiEl.innerHTML = html;
  }

  // -------------------------------------------------------------
  // Clean Look Charts with Value Labels & Click-to-Filter
  // -------------------------------------------------------------
  var cleanBarValuePlugin = {
    id: 'cleanBarValues',
    afterDatasetsDraw: function (chart) {
      var ctx = chart.ctx;
      ctx.save();
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#181712';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';

      chart.data.datasets.forEach(function (dataset, i) {
        var meta = chart.getDatasetMeta(i);
        if (meta.hidden) return;
        meta.data.forEach(function (element, index) {
          var val = dataset.data[index];
          if (val !== null && val !== undefined && val > 0) {
            ctx.fillText(Number(val).toLocaleString('id-ID'), element.x, element.y - 5);
          }
        });
      });
      ctx.restore();
    }
  };

  function renderCharts() {
    if (typeof Chart === 'undefined') return;

    var scopeRules = getScopeRules();
    var selectedCat = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';

    // Chart 1: Clean Look Bar Chart per Kategori A01 - A06
    var catLabels = CATEGORIES.map(function (c) { return c.code + ' ' + c.shortName; });
    var catValues = [];
    var catColors = [];

    CATEGORIES.forEach(function (c) {
      var sum = scopeRules
        .filter(function (r) { return r.cat === c.code; })
        .reduce(function (acc, r) { return acc + getRuleCount(r, currentPeriod); }, 0);
      catValues.push(sum);
      if (!selectedCat || selectedCat === c.code) {
        catColors.push(c.color);
      } else {
        catColors.push('rgba(140,140,135,0.28)');
      }
    });

    var ctxCat = document.getElementById('chartAnomalyCat');
    if (ctxCat) {
      if (charts.cat) charts.cat.destroy();
      charts.cat = new Chart(ctxCat, {
        type: 'bar',
        plugins: [cleanBarValuePlugin],
        data: {
          labels: catLabels,
          datasets: [{
            label: 'Jumlah NIK Anomali',
            data: catValues,
            backgroundColor: catColors,
            borderRadius: 8,
            maxBarThickness: 54
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 22 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                afterLabel: function () {
                  return 'Klik batang ini untuk lihat detail & download Excel';
                }
              }
            }
          },
          scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, grid: { color: 'rgba(140,140,135,0.15)' } }
          },
          onClick: function (evt, elements) {
            if (!elements || !elements.length) return;
            var idx = elements[0].index;
            var clickedCat = CATEGORIES[idx];
            if (!clickedCat) return;
            selectCategory(clickedCat.code, true);
          }
        }
      });
    }

    // Chart 2: Clean Look Perbandingan Bulanan (Aktif vs Sudah Diperbaiki)
    var activeRulesForMom = selectedCat
      ? scopeRules.filter(function (r) { return r.cat === selectedCat; })
      : scopeRules;

    var sepTotal = 0, octTotal = 0, novTotal = 0, resolvedTotal = 0;
    activeRulesForMom.forEach(function (r) {
      sepTotal += getRuleCount(r, '2026-09');
      octTotal += getRuleCount(r, '2026-10');
      novTotal += getRuleCount(r, '2026-11');
      resolvedTotal += (r.resolvedThisMonth || 0);
    });

    var octResolved = Math.round(resolvedTotal * 0.88);
    var sepResolved = Math.round(resolvedTotal * 0.76);

    var ctxMom = document.getElementById('chartAnomalyMom');
    if (ctxMom) {
      if (charts.mom) charts.mom.destroy();
      charts.mom = new Chart(ctxMom, {
        type: 'bar',
        plugins: [cleanBarValuePlugin],
        data: {
          labels: ['Sep 2026', 'Okt 2026', 'Nov 2026'],
          datasets: [
            {
              label: 'Anomali Masih Aktif',
              data: [sepTotal, octTotal, novTotal],
              backgroundColor: '#3987e5',
              borderRadius: 8,
              maxBarThickness: 44
            },
            {
              label: 'Sudah Diperbaiki (Selesai)',
              data: [sepResolved, octResolved, resolvedTotal],
              backgroundColor: '#0ca30c',
              borderRadius: 8,
              maxBarThickness: 44
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 22 } },
          plugins: {
            legend: { position: 'top' }
          },
          scales: {
            x: { grid: { display: false } },
            y: { beginAtZero: true, grid: { color: 'rgba(140,140,135,0.15)' } }
          },
          onClick: function (evt, elements) {
            if (!elements || !elements.length) return;
            var dsIdx = elements[0].datasetIndex;
            var momEl = document.getElementById('aMomStatus');
            if (momEl) {
              momEl.value = dsIdx === 1 ? 'resolved' : 'active';
              applyFilters();
              var actionSec = document.getElementById('anomalyActionSection');
              if (actionSec) actionSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
          }
        }
      });
    }
  }

  // -------------------------------------------------------------
  // Render Category Detail Rules Matrix (A01 - A06)
  // -------------------------------------------------------------
  function renderCategoryMatrix(filteredRules) {
    var gridEl = document.getElementById('anomalyCatGrid');
    if (!gridEl) return;

    var prevPeriod = getPrevPeriod(currentPeriod);
    var html = '';

    CATEGORIES.forEach(function (cat) {
      var catRules = filteredRules.filter(function (r) { return r.cat === cat.code; });
      if (catRules.length === 0) return;

      var catTotalNow = 0;
      var catTotalPrev = 0;
      catRules.forEach(function (r) {
        catTotalNow += getRuleCount(r, currentPeriod);
        catTotalPrev += (r.counts[prevPeriod] !== undefined ? r.counts[prevPeriod] : getRuleCount(r, currentPeriod));
      });
      var catDelta = catTotalNow - catTotalPrev;
      var catDeltaHtml = catDelta < 0
        ? '<span class="rule-delta down">↓ ' + fmtNum(Math.abs(catDelta)) + ' selesai</span>'
        : (catDelta > 0 ? '<span class="rule-delta up">↑ +' + fmtNum(catDelta) + '</span>' : '<span class="rule-delta flat">Tetap</span>');

      html += '<div class="rule-cat-card">' +
        '<div class="rule-cat-head">' +
          '<div>' +
            '<div class="rule-cat-title"><span class="rule-cat-code">' + cat.code + '</span> ' + cat.shortName + '</div>' +
            '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + cat.subtitle + '</div>' +
          '</div>' +
          '<div class="rule-cat-meta">' +
            '<span>' + fmtNum(catTotalNow) + ' NIK</span>' +
            catDeltaHtml +
            '<button type="button" class="cat-kpi-dl" data-dl-cat="' + cat.code + '" title="Download Excel ' + cat.name + '">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
              'Unduh Excel ' + cat.code +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="rule-list">';

      catRules.forEach(function (r) {
        var cNow = getRuleCount(r, currentPeriod);
        var cPrev = r.counts[prevPeriod] !== undefined ? r.counts[prevPeriod] : cNow;
        var diff = cNow - cPrev;
        var diffCls = diff < 0 ? 'down' : (diff > 0 ? 'up' : 'flat');
        var diffTxt = cNow === 0 && diff === 0 ? '✓ Bersih' : (diff < 0 ? '↓ ' + fmtNum(Math.abs(diff)) : (diff > 0 ? '↑ +' + fmtNum(diff) : '0'));
        var isAct = activeRuleId === r.id ? ' active' : '';
        var newTag = r.isNew ? '<span class="tag-new-rule">ATURAN BARU</span>' : '';

        html += '<div class="rule-item' + isAct + '" data-rule-id="' + r.id + '" title="Klik untuk melihat daftar karyawan pada item #' + r.num + '">' +
          '<div class="rule-id">' + r.num + '.</div>' +
          '<div class="rule-name-wrap">' +
            '<div class="rule-name"><span>' + r.name + '</span>' + newTag + '</div>' +
            '<div class="rule-desc">Standar: ' + r.expectedParam + '</div>' +
          '</div>' +
          '<div>' + severityBadge(r.severity, cNow) + '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<div class="rule-count' + (cNow === 0 ? ' zero' : '') + '">' + fmtNum(cNow) + '</div>' +
            '<div class="rule-delta ' + diffCls + '" title="Bulan lalu: ' + fmtNum(cPrev) + '">' + diffTxt + '</div>' +
          '</div>' +
        '</div>';
      });

      html += '</div></div>';
    });

    if (!html) {
      html = '<div class="card" style="grid-column:1/-1;text-align:center;padding:36px;color:var(--text-muted);">Tidak ada item anomali yang cocok dengan pencarian saat ini.</div>';
    }

    gridEl.innerHTML = html;
  }

  function renderActiveSelectionBanner() {
    var bannerEl = document.getElementById('activeRuleBanner');
    var catVal = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
    var exportBtnLabel = document.getElementById('btnExportLabel');
    var exportTableLabel = document.getElementById('btnExportTableLabel');
    var rulesTitle = document.getElementById('anomalyRulesTitle');
    var detailHeading = document.getElementById('anomalyDetailHeading');

    var catObj = CATEGORIES.find(function (c) { return c.code === catVal; });
    var ruleObj = RULES.find(function (r) { return r.id === activeRuleId; });

    if (exportBtnLabel) {
      exportBtnLabel.textContent = ruleObj
        ? ('Download Excel (Item #' + ruleObj.num + ')')
        : (catObj ? ('Download Excel (' + catObj.code + ' ' + catObj.shortName + ')') : 'Download Excel (Semua)');
    }
    if (exportTableLabel) {
      exportTableLabel.textContent = ruleObj
        ? ('Download Excel Item #' + ruleObj.num)
        : (catObj ? ('Download Excel Kategori ' + catObj.code) : 'Download Excel Detail Ini');
    }
    if (rulesTitle) {
      rulesTitle.textContent = catObj
        ? ('Rincian Item Anomali — ' + catObj.name)
        : 'Rincian Item Anomali per Kategori (A01 – A06)';
    }
    if (detailHeading) {
      detailHeading.textContent = ruleObj
        ? ('Detail Data Karyawan — Item #' + ruleObj.num + ': ' + ruleObj.name)
        : (catObj ? ('Detail Data Karyawan — Kategori ' + catObj.name) : 'Detail Data Karyawan Terdampak (Semua Kategori)');
    }

    if (!bannerEl) return;

    if (!ruleObj && !catObj) {
      bannerEl.style.display = 'none';
      bannerEl.innerHTML = '';
      return;
    }

    if (ruleObj) {
      var cNow = getRuleCount(ruleObj, currentPeriod);
      bannerEl.style.display = 'flex';
      bannerEl.innerHTML = '' +
        '<div>' +
          '<div style="font-size:13.5px;font-weight:800;color:var(--text-primary);display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span class="rule-cat-code">' + ruleObj.cat + ' &middot; Item #' + ruleObj.num + '</span>' +
            '<span>' + ruleObj.name + '</span>' +
            severityBadge(ruleObj.severity, cNow) +
            '<span class="mono" style="font-size:12.5px;">(' + fmtNum(cNow) + ' NIK)</span>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">' +
            '<b>Tindak Lanjut Tim SM:</b> ' + ruleObj.actionHint +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<button type="button" class="btn-excel" id="btnBannerDlRule">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
            'Download Excel Item #' + ruleObj.num +
          '</button>' +
          '<button type="button" class="chip-reset" id="btnClearRuleSelection">Tampilkan Semua</button>' +
        '</div>';
    } else if (catObj) {
      bannerEl.style.display = 'flex';
      bannerEl.innerHTML = '' +
        '<div>' +
          '<div style="font-size:13.5px;font-weight:800;color:var(--text-primary);display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span class="rule-cat-code">' + catObj.code + '</span>' +
            '<span>Kategori ' + catObj.shortName + '</span>' +
          '</div>' +
          '<div style="font-size:12px;color:var(--text-secondary);margin-top:3px;">' +
            catObj.subtitle +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<button type="button" class="btn-excel" id="btnBannerDlCat">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
            'Download Excel ' + catObj.code + ' (' + catObj.shortName + ')' +
          '</button>' +
          '<button type="button" class="chip-reset" id="btnClearRuleSelection">Tampilkan Semua Kategori</button>' +
        '</div>';
    }

    var btnClear = document.getElementById('btnClearRuleSelection');
    if (btnClear) {
      btnClear.addEventListener('click', function () {
        activeRuleId = '';
        currentPage = 1;
        var catEl = document.getElementById('aCategory');
        if (catEl) catEl.value = '';
        applyFilters();
      });
    }
    var btnDlRule = document.getElementById('btnBannerDlRule');
    if (btnDlRule && ruleObj) {
      btnDlRule.addEventListener('click', function () {
        downloadExcelForCategory(ruleObj.cat, ruleObj.id);
      });
    }
    var btnDlCat = document.getElementById('btnBannerDlCat');
    if (btnDlCat && catObj) {
      btnDlCat.addEventListener('click', function () {
        downloadExcelForCategory(catObj.code, '');
      });
    }
  }

  var currentPage = 1;
  var pageSize = 100;
  var lastFilteredEmployees = [];

  function buildPaginationHtml(totalRows, startIdx, endIdx, page, totalPages) {
    if (totalRows === 0) return '';
    var fromNum = startIdx + 1;
    var toNum = endIdx;

    var pages = [];
    if (totalPages <= 7) {
      for (var i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (page > 3) pages.push('...');
      var startP = Math.max(2, page - 1);
      var endP = Math.min(totalPages - 1, page + 1);
      for (var p = startP; p <= endP; p++) pages.push(p);
      if (page < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }

    var btnsHtml = '';
    btnsHtml += '<button type="button" class="page-btn" data-page="1"' + (page <= 1 ? ' disabled' : '') + ' title="Halaman Pertama">&laquo;</button>';
    btnsHtml += '<button type="button" class="page-btn" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>&lsaquo; Prev</button>';

    pages.forEach(function (p) {
      if (p === '...') {
        btnsHtml += '<span class="page-dots">&hellip;</span>';
      } else {
        btnsHtml += '<button type="button" class="page-btn' + (p === page ? ' active' : '') + '" data-page="' + p + '">' + fmtNum(p) + '</button>';
      }
    });

    btnsHtml += '<button type="button" class="page-btn" data-page="' + (page + 1) + '"' + (page >= totalPages ? ' disabled' : '') + '>Next &rsaquo;</button>';
    btnsHtml += '<button type="button" class="page-btn" data-page="' + totalPages + '"' + (page >= totalPages ? ' disabled' : '') + ' title="Halaman Terakhir">&raquo;</button>';

    return '' +
      '<div class="page-info">' +
        'Menampilkan <b>' + fmtNum(fromNum) + ' &ndash; ' + fmtNum(toNum) + '</b> dari total <b>' + fmtNum(totalRows) + '</b> baris data karyawan ' +
        '(Halaman <b>' + fmtNum(page) + '</b> dari <b>' + fmtNum(totalPages) + '</b>)' +
      '</div>' +
      '<div class="page-controls">' + btnsHtml + '</div>';
  }

  function renderTable(employees) {
    lastFilteredEmployees = employees || [];
    var tbody = document.getElementById('anomalyBody');
    var countLabel = document.getElementById('anomalyTableCount');
    var pagTop = document.getElementById('anomalyPaginationTop');
    var pagBot = document.getElementById('anomalyPaginationBottom');
    if (!tbody) return;

    var totalRows = lastFilteredEmployees.length;

    if (totalRows === 0) {
      if (countLabel) {
        countLabel.innerHTML = 'Menampilkan <b>0</b> baris data karyawan';
      }
      if (pagTop) { pagTop.style.display = 'none'; pagTop.innerHTML = ''; }
      if (pagBot) { pagBot.style.display = 'none'; pagBot.innerHTML = ''; }
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--text-muted);">Tidak ada data anomali untuk filter ini (atau item ini memiliki 0 temuan).</td></tr>';
      return;
    }

    var pageSizeEl = document.getElementById('aPageSize');
    if (pageSizeEl && pageSizeEl.value) {
      pageSize = pageSizeEl.value;
    }

    var totalPages = 1;
    var startIdx = 0;
    var endIdx = totalRows;

    if (pageSize !== 'all') {
      var sizeNum = parseInt(pageSize, 10) || 100;
      totalPages = Math.max(1, Math.ceil(totalRows / sizeNum));
      if (currentPage > totalPages) currentPage = totalPages;
      if (currentPage < 1) currentPage = 1;
      startIdx = (currentPage - 1) * sizeNum;
      endIdx = Math.min(totalRows, startIdx + sizeNum);
    } else {
      currentPage = 1;
    }

    if (countLabel) {
      countLabel.innerHTML = 'Menampilkan <b>' + fmtNum(startIdx + 1) + ' &ndash; ' + fmtNum(endIdx) + '</b> dari total <b>' + fmtNum(totalRows) + '</b> baris data karyawan (seluruh <b>' + fmtNum(totalRows) + '</b> baris siap diunduh ke Microsoft Excel)';
    }

    var pagHtml = buildPaginationHtml(totalRows, startIdx, endIdx, currentPage, totalPages);
    if (pagTop) {
      pagTop.style.display = 'flex';
      pagTop.innerHTML = pagHtml;
    }
    if (pagBot) {
      pagBot.style.display = totalRows > 10 ? 'flex' : 'none';
      pagBot.innerHTML = pagHtml;
    }

    var pageEmployees = lastFilteredEmployees.slice(startIdx, endIdx);
    var html = '';
    pageEmployees.forEach(function (e) {
      var momBadge = '';
      if (e.momStatus === 'New This Month') {
        momBadge = '<span class="badge b-critical">Baru Bulan Ini</span>';
      } else if (e.momStatus === 'Resolved (Fixed)') {
        momBadge = '<span class="badge b-good">Sudah Diperbaiki ✓</span>';
      } else {
        momBadge = '<span class="badge b-warning">Belum Diperbaiki</span>';
      }

      var srcBadge = e.dataSource === 'NON_SAP'
        ? '<span class="tag-src nonsap" title="Data Non-SAP (' + (e.rawSource || 'BU_MANUAL') + ') — Follow-up HR BU">NON-SAP (' + (e.rawSource || 'BU_MANUAL') + ')</span>'
        : '<span class="tag-src sap" title="Data SAP — Perbaikan langsung di SAP oleh PIC SM">SAP</span>';

      html += '<tr>' +
        '<td><div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start;">' +
          severityBadge(e.severity, 1) +
          momBadge +
        '</div></td>' +
        '<td>' +
          '<div class="cell-name"><span class="mono" style="color:var(--accent-ink);">' + e.catCode + ' &middot; #' + e.ruleNum + '</span> ' + (e.isNewRule ? '<span class="tag-new-rule">BARU</span>' : '') + '</div>' +
          '<div class="cell-sub" style="max-width:240px;">' + e.ruleName + '</div>' +
        '</td>' +
        '<td>' +
          '<div class="cell-name">' + e.name + '</div>' +
          '<div class="cell-sub mono">NIK: ' + e.nik + '</div>' +
        '</td>' +
        '<td>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span>' + e.company + '</span>' + srcBadge + '</div>' +
          '<div class="cell-sub">' + e.pillar + '</div>' +
        '</td>' +
        '<td><span class="val-box val-actual">' + e.actualValue + '</span></td>' +
        '<td><span class="val-box val-expected">' + e.expectedValue + '</span></td>' +
        '<td><b>' + e.smPic + '</b></td>' +
      '</tr>';
    });

    tbody.innerHTML = html;
  }

  function selectCategory(catCode, scrollToDetail) {
    var catEl = document.getElementById('aCategory');
    if (!catEl) return;
    if (catEl.value === catCode) {
      catEl.value = '';
    } else {
      catEl.value = catCode;
    }
    activeRuleId = '';
    currentPage = 1;
    applyFilters();
    if (scrollToDetail && catEl.value) {
      var rulesSec = document.getElementById('anomalyRulesSection');
      if (rulesSec) rulesSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function applyFilters() {
    var periodEl = document.getElementById('aPeriod');
    if (periodEl && periodEl.value) currentPeriod = periodEl.value;

    recomputeDynamicRuleCounts();
    var filteredRules = getFilteredRules();
    var filteredEmployees = getFilteredEmployees(filteredRules);

    var statsEl = document.getElementById('anomalyStats');
    if (statsEl) {
      var totalNow = filteredRules.reduce(function (acc, r) { return acc + getRuleCount(r, currentPeriod); }, 0);
      statsEl.innerHTML = 'Total: <b>' + fmtNum(totalNow) + '</b> NIK pada <b>' + filteredRules.length + '</b> aturan';
    }

    renderSourceTreatmentCards();
    renderCategoryCards();
    renderCharts();
    renderCategoryMatrix(filteredRules);
    renderActiveSelectionBanner();
    renderTable(filteredEmployees);
  }

  function bindEvents() {
    var filterIds = ['aPeriod', 'aRuleScope', 'aCategory', 'aDataSource', 'aMomStatus', 'aPillar', 'aSmPic'];
    filterIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && !el._bound) {
        el.addEventListener('change', function () {
          if (id === 'aCategory') activeRuleId = '';
          currentPage = 1;
          applyFilters();
        });
        el._bound = true;
      }
    });

    var srcRowEl = document.getElementById('anomalySourceRow');
    if (srcRowEl && !srcRowEl._bound) {
      srcRowEl.addEventListener('click', function (e) {
        var dlBtn = e.target.closest('[data-dl-src]');
        if (dlBtn) {
          e.stopPropagation();
          var dlSrc = dlBtn.getAttribute('data-dl-src');
          var catVal = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
          downloadExcelForCategory(catVal, activeRuleId, dlSrc);
          return;
        }
        var card = e.target.closest('[data-src-card]');
        if (!card) return;
        var srcKey = card.getAttribute('data-src-card');
        var srcSelect = document.getElementById('aDataSource');
        if (srcSelect) {
          srcSelect.value = srcKey;
          currentPage = 1;
          applyFilters();
        }
        openSourceBreakdownModal(srcKey);
      });
      srcRowEl._bound = true;
    }

    // Source Breakdown Modal bindings
    var srcModal = document.getElementById('sourceBreakdownModal');
    var srcModalClose = document.getElementById('sourceModalClose');
    if (srcModalClose && !srcModalClose._bound) {
      srcModalClose.addEventListener('click', closeSourceBreakdownModal);
      srcModalClose._bound = true;
    }
    if (srcModal && !srcModal._bound) {
      srcModal.addEventListener('click', function (e) {
        if (e.target === srcModal) closeSourceBreakdownModal();
      });
      srcModal._bound = true;
    }
    if (!document._srcModalEscBound) {
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeSourceBreakdownModal();
      });
      document._srcModalEscBound = true;
    }
    var srcModalSearch = document.getElementById('sourceModalSearch');
    if (srcModalSearch && !srcModalSearch._bound) {
      srcModalSearch.addEventListener('input', renderSourceModalCompanyTable);
      srcModalSearch._bound = true;
    }
    var srcModalExcelBtn = document.getElementById('btnSourceModalExcel');
    if (srcModalExcelBtn && !srcModalExcelBtn._bound) {
      srcModalExcelBtn.addEventListener('click', function () {
        var catVal = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
        downloadExcelForCategory(catVal, activeRuleId, activeSourceModalKey);
      });
      srcModalExcelBtn._bound = true;
    }
    var srcModalPillarGrid = document.getElementById('sourceModalPillarGrid');
    if (srcModalPillarGrid && !srcModalPillarGrid._bound) {
      srcModalPillarGrid.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-modal-pillar]');
        if (!chip) return;
        var pName = chip.getAttribute('data-modal-pillar');
        var pilEl = document.getElementById('aPillar');
        if (pilEl) {
          var matched = false;
          for (var i = 0; i < pilEl.options.length; i++) {
            if (pilEl.options[i].value.toUpperCase() === pName.toUpperCase()) {
              pilEl.value = pilEl.options[i].value;
              matched = true;
              break;
            }
          }
          if (!matched) {
            var opt = document.createElement('option');
            opt.value = pName;
            opt.textContent = pName;
            pilEl.appendChild(opt);
            pilEl.value = pName;
          }
          currentPage = 1;
          applyFilters();
          closeSourceBreakdownModal();
          var tblSec = document.getElementById('anomalyActionSection');
          if (tblSec) tblSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      srcModalPillarGrid._bound = true;
    }
    var srcModalCompBody = document.getElementById('sourceModalCompBody');
    if (srcModalCompBody && !srcModalCompBody._bound) {
      srcModalCompBody.addEventListener('click', function (e) {
        var tr = e.target.closest('tr[data-modal-company]');
        if (!tr) return;
        var compName = tr.getAttribute('data-modal-company');
        var sEl = document.getElementById('aSearch');
        if (sEl && compName) {
          sEl.value = compName;
          currentPage = 1;
          applyFilters();
          closeSourceBreakdownModal();
          var tblSec = document.getElementById('anomalyActionSection');
          if (tblSec) tblSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      srcModalCompBody._bound = true;
    }

    var pageSizeEl = document.getElementById('aPageSize');
    if (pageSizeEl && !pageSizeEl._bound) {
      pageSizeEl.addEventListener('change', function () {
        pageSize = pageSizeEl.value;
        currentPage = 1;
        renderTable(lastFilteredEmployees);
      });
      pageSizeEl._bound = true;
    }

    ['anomalyPaginationTop', 'anomalyPaginationBottom'].forEach(function (pagId) {
      var pagEl = document.getElementById(pagId);
      if (pagEl && !pagEl._bound) {
        pagEl.addEventListener('click', function (e) {
          var btn = e.target.closest('.page-btn');
          if (!btn || btn.disabled) return;
          var targetPage = parseInt(btn.getAttribute('data-page'), 10);
          if (!isNaN(targetPage) && targetPage >= 1 && targetPage !== currentPage) {
            currentPage = targetPage;
            renderTable(lastFilteredEmployees);
            if (pagId === 'anomalyPaginationBottom') {
              var tableSec = document.getElementById('anomalyActionSection');
              if (tableSec) tableSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }
        });
        pagEl._bound = true;
      }
    });

    var searchEl = document.getElementById('aSearch');
    if (searchEl && !searchEl._bound) {
      searchEl.addEventListener('input', function () {
        currentPage = 1;
        applyFilters();
      });
      searchEl._bound = true;
    }

    var resetEl = document.getElementById('aReset');
    if (resetEl && !resetEl._bound) {
      resetEl.addEventListener('click', function () {
        if (searchEl) searchEl.value = '';
        ['aCategory', 'aDataSource', 'aPillar', 'aSmPic'].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.value = '';
        });
        var scopeEl = document.getElementById('aRuleScope');
        if (scopeEl) scopeEl.value = 'all';
        var momEl = document.getElementById('aMomStatus');
        if (momEl) momEl.value = 'active';
        var perEl = document.getElementById('aPeriod');
        if (perEl) perEl.value = '2026-11';
        activeRuleId = '';
        currentPage = 1;
        applyFilters();
      });
      resetEl._bound = true;
    }

    // Top 6 Category Cards click & Excel download button click
    var kpiEl = document.getElementById('anomalyKpiRow');
    if (kpiEl && !kpiEl._bound) {
      kpiEl.addEventListener('click', function (e) {
        var dlBtn = e.target.closest('[data-dl-cat]');
        if (dlBtn) {
          e.stopPropagation();
          var dlCat = dlBtn.getAttribute('data-dl-cat');
          downloadExcelForCategory(dlCat, '');
          return;
        }
        var card = e.target.closest('[data-cat-card]');
        if (!card) return;
        var catCode = card.getAttribute('data-cat-card');
        selectCategory(catCode, true);
      });
      kpiEl._bound = true;
    }

    // Category Matrix rule click & Excel button click
    var gridEl = document.getElementById('anomalyCatGrid');
    if (gridEl && !gridEl._bound) {
      gridEl.addEventListener('click', function (e) {
        var dlBtn = e.target.closest('[data-dl-cat]');
        if (dlBtn) {
          e.stopPropagation();
          downloadExcelForCategory(dlBtn.getAttribute('data-dl-cat'), '');
          return;
        }
        var item = e.target.closest('.rule-item');
        if (!item) return;
        var rId = item.getAttribute('data-rule-id');
        if (activeRuleId === rId) {
          activeRuleId = '';
        } else {
          activeRuleId = rId;
        }
        currentPage = 1;
        applyFilters();
        var tableSec = document.getElementById('anomalyActionSection');
        if (tableSec && activeRuleId) {
          tableSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
      gridEl._bound = true;
    }

    // Export Excel buttons in Filterbar and Table header
    ['btnExportFilteredExcel', 'btnExportTableExcel'].forEach(function (btnId) {
      var btn = document.getElementById(btnId);
      if (btn && !btn._bound) {
        btn.addEventListener('click', function () {
          var catVal = document.getElementById('aCategory') ? document.getElementById('aCategory').value : '';
          downloadExcelForCategory(catVal, activeRuleId);
        });
        btn._bound = true;
      }
    });

    // Topbar Refresh BQ button
    var refreshBtn = document.getElementById('btnRefreshBq');
    if (refreshBtn && !refreshBtn._bound) {
      refreshBtn.addEventListener('click', function () {
        syncFromBigQueryBackend(true);
      });
      refreshBtn._bound = true;
    }
  }

  var bqSynced = false;
  var bqSyncInFlight = false;

  function buildLiveBqActualDetail(rule, raw, idx, company) {
    if (!raw) return buildActualAnomalyDetail(rule, idx, { company: company });
    switch (rule.id) {
      case 'R01': return 'Status: ' + (raw.work_contract || 'Permanent') + ', tetapi End of Contract tertulis ' + (raw.end_of_contract || '—');
      case 'R02': return 'Status: ' + (raw.work_contract || 'Contract') + ', tetapi End of Contract Kosong';
      case 'R03': return 'Kontrak (' + (raw.work_contract || 'Non-Permanent') + ') berakhir ' + (raw.end_of_contract || '—') + ', masih Aktif';
      case 'R04': return 'Status Probation sejak Join Date ' + (raw.join_date || '—') + ' (> 6 bulan)';
      case 'R05': return 'Kolom Work Contract Kosong';
      case 'R06': return 'Join Date tertulis ' + (raw.join_date || '—') + ' (Melewati tanggal snapshot)';
      case 'R07': return 'Join Date tertulis ' + (raw.join_date || '—') + ' (Sebelum 1970)';
      case 'R08': return 'Join Date ' + (raw.join_date || '—') + ', tetapi End of Contract ' + (raw.end_of_contract || '—');
      case 'R09': return 'Tanggal efektif jabatan/promosi/rotasi di masa depan';
      case 'R10': return 'Tanggal promosi/rotasi sebelum Hiring Date (' + (raw.hiring_date || '—') + ')';
      case 'R11': return 'Join Date ' + (raw.join_date || '—') + ' vs Hiring Date ' + (raw.hiring_date || '—');
      case 'R12': return 'Kolom Tanggal Lahir Kosong';
      case 'R13': return 'Tanggal Lahir: ' + (raw.date_of_birth || '—') + ' (Di luar rentang 17–70 thn)';
      case 'R14': return 'Tanggal Lahir: ' + (raw.date_of_birth || '—') + ', Join Date: ' + (raw.join_date || '—') + ' (< 16 thn)';
      case 'R15': return 'NIK ' + (raw.nik || '—') + ' tercatat ganda di data aktif ' + company;
      case 'R16': return 'Nama & Tgl Lahir (' + (raw.date_of_birth || '—') + ') sama dengan NIK aktif lain';
      case 'R17': return 'Email ' + (raw.office_email || '—') + ' dipakai lebih dari 1 NIK';
      case 'R18': return 'Atasan langsung tercatat dirinya sendiri (NIK: ' + (raw.supervisor_nik || '—') + ')';
      case 'R19': return 'Atasan (NIK: ' + (raw.supervisor_nik || '—') + ') tidak aktif / tidak ada di data aktif';
      case 'R20': return 'Kolom Atasan Langsung Kosong';
      case 'R21': return 'Kolom Gender Kosong';
      case 'R22': return 'Kolom Layer Kosong (PS Level: ' + (raw.ps_level || '—') + ')';
      case 'R23': return 'Kolom PS Level Kosong (Layer: ' + (raw.layer || '—') + ')';
      case 'R24': return 'Kolom Nama Posisi/Jabatan Kosong';
      case 'R25': return raw.office_email ? ('Format email tidak valid: ' + raw.office_email) : 'Kolom Email Kantor Kosong';
      case 'R26': return 'Kolom Data Source Kosong';
      case 'R27': return 'Tercatat di p_exit_employee (LWD: ' + (raw.exit_lwd || '—') + (raw.exit_reason ? ', ' + raw.exit_reason : '') + ') tapi masih Aktif';
      case 'R28': return 'Layer: ' + (raw.layer || '—') + ' tidak sesuai dengan PS Level: ' + (raw.ps_level || '—');
      case 'R29': return 'C-Level: "' + (raw.c_level || '—') + '" | Critical Pos: "' + (raw.critical_position || '—') + '"';
      case 'R30': return 'Kolom Kewarganegaraan (Nationality) Kosong';
      default: return buildActualAnomalyDetail(rule, idx, { company: company });
    }
  }

  var SM_PIC_COMPANY_MAP = {
    'PT. BERAU COAL ENERGY': 'Hilda',
    'PT. BERAU COAL ENERGY TBK.': 'Hilda',
    'PT. ARMADIAN TRITUNGGAL': 'Hilda',
    'PT. MUTIARA TANJUNG LESTARI': 'Hilda',
    'PT. KARUNIA MUTIARA MITRA': 'Via',
    'PT. BERAU COAL': 'Hilda',
    'POLITEKNIK SINAR MAS BERAU COAL': 'Hilda',
    'PT. SINARMAS MULTIFINANCE': 'Bunga',
    'AB SINAR MAS MULTIFINANCE': 'Bunga',
    'AB SINARMAS MULTIFINANCE': 'Bunga',
    'PT. BORNEO INDOBARA': 'Via',
    'PT. KUANSING INTI MAKMUR': 'Via',
    'PT. BUNGO BARA UTAMA': 'Via',
    'PT. ROUNDHILL CAPITAL INDONESIA': 'Via',
    'PT. BUANA BARA EKAPRATAMA': 'Via',
    'PT. ALDIRACITA SEKURITAS': 'Era',
    'PT. KIRANA CHATULISTIWA': 'Via',
    'PT. GERAK BANGUN UTAMA': 'Via',
    'PT. HUTAN RINDANG BANUA': 'Via',
    'PT. BUNGO BARA MAKMUR': 'Via',
    'PT. GOLDEN ENERGY MINES': 'Via',
    'PT. GOLDEN ENERGY & RESOURCE': 'Via',
    'PT. BARASENTOSA LESTARI': 'Via',
    'PT. DWI GUNA LAKSANA': 'Via',
    'PT. SURYA TIMUR ALAM RAYA': 'Era',
    'PT. SINARMAS SEKURITAS': 'Bunga',
    'PT. SINARMAS ASSET MANAGEMENT': 'Bunga',
    'PT. BIMA MULTI FINANCE': 'Bunga',
    'PT. NANO MEGANG FUTURES': 'Bunga',
    'PT ASURANSI JIWA STARINVESTAMA': 'Bunga',
    'PT. FESTIVAL CITRA LESTARI': 'Bunga',
    'PT. NARINDO SOLUSI TELEKOMUNIKASI': 'Bunga',
    'PT. PROTEKSI DIGITAL PIALANG ASURANSI': 'Era',
    'PT. TUMBUH BERSAMA NANO': 'Bunga',
    'PT. SEMESTA QUANTUM ETERNITI': 'Hilda',
    'PT. PASAR DANA PINJAMAN': 'Era',
    'PT. NUSAJAYA PERSADATAMA MANDIRI': 'Via',
    'PT. SUBAGA MITRA SOLUSI': 'Bunga',
    'PT. NIRMALA TARUNA': 'Bunga',
    'PT. SUARA KARYA HARMONI': 'Hilda',
    'PT. TRANSPACIFIC FINANCE': 'Era',
    'YAYASAN ITSB': 'Era',
    'ESSENS RENEWABLE PRIVATE LTD.': 'Era',
    'PT. GAN MITRA USAHA': 'Era',
    'PT. STAR POIN INDONESIA': 'Era',
    'RENCANA MULIA BARATAMA': 'Via',
    'PT. WARUNG KONTEN WADAH KREASI': 'Bunga',
    'INDO BARA PRATAMA': 'Via',
    'PT. TIMUR SUBUR': 'Bunga',
    'PT. TANGGUH OPTIMA PRIMA': 'Bunga',
    'PT ETERNAL BUANA CHEMICAL': 'Bunga',
    'WAHANA INTERFOOD NUSANTARA': 'Hilda',
    "PT. D'LANIER GAYA INDONESIA": 'Hilda',
    'PT. ETERINDO NUSA GRAHA': 'Bunga',
    'PT. PETROWIDADA': 'Bunga',
    'PT. MANGGALA ALAM LESTARI': 'Via',
    'PT. ANDALAN SATRIA LESTARI': 'Via',
    'PT. ANDALAN SATRIA CEMERLANG': 'Via',
    'PT. SOLAR ENERGI UTAMA': 'Era',
    'PT. ENERGI JAYA INOVASI': 'Era',
    'PT. SUMBER DAYA PEMBANGUNAN': 'Era',
    'PT. ENERGI INDONESIA BERKARYA': 'Bunga',
    'PT. SINARTAMA GUNITA': 'Era',
    'SINAR MAS MULTIARTHA TBK': 'Bunga',
    'SOLAR UNITED N. PTE. LTD.': 'Era',
    'PT. KREDIT RATING INDONESIA': 'Era',
    'PT. EKA MANUNGGAL PERSADA': 'Via',
    'SUN HOLDING VIETNAM': 'Era',
    'PT. KAWAN CICIL TEKNOLOGI': 'Era',
    'PT. TRISULA KENCANA SAKTI': 'Via',
    'PT. WAHANA RIMBA LESTARI': 'Via',
    'PT. EXPLOITASI ENERGI INDONESIA': 'Via',
    'ALDIRACITA GLOBAL INVESTMENT PTE. LTD': 'Era',
    'PT. ERA MITRA SELARAS': 'Via',
    'PT. PERDANA WAHANA SENTOSA': 'Era',
    'PT. PETRO TRADA NUSANTARA': 'Era',
    'PT. KELOLA MITRA INVESTAMA': 'Era',
    'STAR AELIANA 1 PTE. LTD': 'Era',
    'PT. LAWAKI TIAR RAYA': 'Via',
    'PT. BERKAT NUSANTARA INDAH': 'Via',
    'SHENZHEN OLIVE LINK GLOBAL SUPPLY': 'Era',
    'PT. TEKNO INOVASI BERSAMA': 'Era',
    'PT. SURYA ENERGI BERKARYA': 'Era',
    'HOSANTECH CO., LTD.': 'Era',
    'NANJING FUND': 'Era',
    'FRONTIER RESOURCES PTE. LTD.': 'Era'
  };

  var SM_PIC_NORM_MAP = {};
  function normComp(s) {
    return String(s || '').toUpperCase().replace(/^PT\.?\s+/i, '').replace(/\bTBK\.?\b/gi, '').replace(/[^A-Z0-9]/g, '');
  }
  Object.keys(SM_PIC_COMPANY_MAP).forEach(function (k) {
    SM_PIC_NORM_MAP[normComp(k)] = SM_PIC_COMPANY_MAP[k];
  });

  function resolveSmPicClient(companyName, serverPic) {
    var knownPics = { 'Bunga': 1, 'Era': 1, 'Via': 1, 'Hilda': 1, 'Fauzan': 1 };
    if (serverPic && knownPics[serverPic]) return serverPic;
    var nk = normComp(companyName);
    if (SM_PIC_NORM_MAP[nk]) return SM_PIC_NORM_MAP[nk];
    var keys = Object.keys(SM_PIC_NORM_MAP);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.length >= 10 && (nk.indexOf(k) === 0 || k.indexOf(nk) === 0)) {
        return SM_PIC_NORM_MAP[k];
      }
    }
    return (serverPic && knownPics[serverPic]) ? serverPic : '—';
  }

  function syncFromBigQueryBackend(forceRefresh) {
    if (bqSyncInFlight) return;
    if (bqSynced && !forceRefresh) return;
    bqSynced = true;
    bqSyncInFlight = true;

    var refreshBtn = document.getElementById('btnRefreshBq');
    var refreshLbl = document.getElementById('btnRefreshBqLabel');
    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.classList.add('spinning');
    }
    if (refreshLbl) {
      refreshLbl.textContent = 'Syncing BQ...';
    }

    var endpointUrl = forceRefresh ? ('/api/anomalies?force=1&t=' + Date.now()) : '/api/anomalies';
    fetch(endpointUrl)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        bqSyncInFlight = false;
        if (data && data.status === 'live' && data.ruleCounts) {
          RULES.forEach(function (r) {
            r.counts['2026-11'] = Number(data.ruleCounts[r.id] || 0);
          });
          if (Array.isArray(data.employees)) {
            var liveEmps = [];
            data.employees.forEach(function (emp, idx) {
              var ruleObj = RULES.find(function (ru) { return ru.id === emp.ruleId; });
              if (!ruleObj) return;
              liveEmps.push({
                rowId: 'BQ-' + (idx + 1),
                nik: emp.nik || '—',
                name: emp.name || '—',
                company: emp.company || 'Unassigned',
                companyCode: emp.companyCode || '',
                pillar: emp.pillar || 'Unassigned',
                smPic: resolveSmPicClient(emp.company, emp.smPic),
                dataSource: normalizeSourceBucket(emp.source),
                rawSource: emp.source || 'SAP',
                ruleId: ruleObj.id,
                ruleNum: ruleObj.num,
                ruleName: ruleObj.name,
                catCode: ruleObj.cat,
                isNewRule: ruleObj.isNew,
                severity: ruleObj.severity,
                momStatus: 'Carry-over',
                actualValue: buildLiveBqActualDetail(ruleObj, emp.raw, idx, emp.company || 'Entitas'),
                expectedValue: ruleObj.expectedParam,
                actionHint: ruleObj.actionHint,
                totalNikInRule: ruleObj.counts['2026-11'] || 0
              });
            });
            sampleEmployees = liveEmps;
            hasLiveBqData = true;
          }
          var badge = document.getElementById('dataSourceBadge');
          if (badge) {
            badge.textContent = 'Big Query';
            badge.className = 'source-badge live';
          }
          if (refreshBtn) {
            refreshBtn.disabled = false;
            refreshBtn.classList.remove('spinning');
          }
          if (refreshLbl) {
            refreshLbl.textContent = 'Updated \u2713';
            setTimeout(function () {
              if (refreshLbl) refreshLbl.textContent = 'Refresh BQ';
            }, 2200);
          }
          applyFilters();
        } else {
          if (refreshBtn) {
            refreshBtn.disabled = false;
            refreshBtn.classList.remove('spinning');
          }
          if (refreshLbl) refreshLbl.textContent = 'Refresh BQ';
        }
      })
      .catch(function () {
        bqSyncInFlight = false;
        if (refreshBtn) {
          refreshBtn.disabled = false;
          refreshBtn.classList.remove('spinning');
        }
        if (refreshLbl) refreshLbl.textContent = 'Refresh BQ';
      });
  }

  function init() {
    if (sampleEmployees.length === 0) {
      generateSampleEmployees();
    }
    bindEvents();
    applyFilters();
    syncFromBigQueryBackend(false);
  }

  return {
    init: init,
    refreshFromBigQuery: function () { syncFromBigQueryBackend(true); },
    getRules: function () { return RULES; },
    downloadExcelForCategory: downloadExcelForCategory
  };
})();
