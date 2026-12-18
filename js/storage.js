/**
 * Manajemen Penyimpanan Lokal (LocalStorage), Data Simulasi, dan Export/Import
 */
import { APP_CONFIG, getCategoryMeta, getLocalDateString } from './config.js';

function csvEscape(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function escapeXmlHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SHEETJS_CDN = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
let sheetJSPromise = null;

function loadSheetJS() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Lingkungan non-browser'));
  }
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (sheetJSPromise) return sheetJSPromise;

  sheetJSPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SHEETJS_CDN;
    script.async = true;
    script.onload = () => {
      if (window.XLSX) resolve(window.XLSX);
      else {
        sheetJSPromise = null;
        reject(new Error('XLSX tidak tersedia setelah script dimuat'));
      }
    };
    script.onerror = () => {
      sheetJSPromise = null;
      reject(new Error('Gagal memuat pustaka SheetJS'));
    };
    document.head.appendChild(script);
  });

  return sheetJSPromise;
}

export const StorageService = {
  hasLocalData() {
    try {
      const rawTx = localStorage.getItem(APP_CONFIG.STORAGE_KEY_TX);
      const parsedTx = rawTx ? JSON.parse(rawTx) : [];
      if (Array.isArray(parsedTx) && parsedTx.length > 0) return true;

      const rawDebts = localStorage.getItem(APP_CONFIG.STORAGE_KEY_DEBTS);
      const parsedDebts = rawDebts ? JSON.parse(rawDebts) : [];
      return Array.isArray(parsedDebts) && parsedDebts.length > 0;
    } catch {
      return false;
    }
  },

  getDebts() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY_DEBTS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Gagal membaca data hutang:', e);
      return [];
    }
  },

  saveDebts(list) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEY_DEBTS, JSON.stringify(list));
  },

  getTransactions() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY_TX);
      if (!raw) return this.seedDemoData();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Gagal membaca transaksi:', e);
      return [];
    }
  },

  saveTransactions(list) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEY_TX, JSON.stringify(list));
  },

  getBudgets() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY_BUDGET);
      return raw ? { ...APP_CONFIG.DEFAULT_BUDGETS, ...JSON.parse(raw) } : { ...APP_CONFIG.DEFAULT_BUDGETS };
    } catch {
      return { ...APP_CONFIG.DEFAULT_BUDGETS };
    }
  },

  saveBudgets(budgets) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEY_BUDGET, JSON.stringify(budgets));
  },

  getTheme() {
    return localStorage.getItem(APP_CONFIG.STORAGE_KEY_THEME) || 'light';
  },

  saveTheme(theme) {
    localStorage.setItem(APP_CONFIG.STORAGE_KEY_THEME, theme);
  },

  createDemoData() {
    const now = new Date();
    const baseTs = Date.now();
    const ym = (offsetMonths, day) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, day);
      return getLocalDateString(d);
    };

    return [
      { id: 'tx-1', type: 'income', amount: 7500000, date: ym(0, 1), category: 'gaji', wallet: 'Rekening BCA', note: 'Gaji Bulanan', createdAt: baseTs - 12000 },
      { id: 'tx-2', type: 'income', amount: 1500000, date: ym(0, 5), category: 'bisnis', wallet: 'Rekening Mandiri', note: 'Proyek Desain Web', createdAt: baseTs - 11000 },
      { id: 'tx-3', type: 'expense', amount: 650000, date: ym(0, 2), category: 'tagihan', wallet: 'Rekening BCA', note: 'Listrik, Air & Internet', createdAt: baseTs - 10000 },
      { id: 'tx-4', type: 'expense', amount: 420000, date: ym(0, 4), category: 'belanja', wallet: 'GoPay', note: 'Belanja Kebutuhan Pokok', createdAt: baseTs - 9000 },
      { id: 'tx-5', type: 'expense', amount: 185000, date: ym(0, 6), category: 'makanan', wallet: 'DANA', note: 'Makan Siang & Kopi Mingguan', createdAt: baseTs - 8000 },
      { id: 'tx-6', type: 'expense', amount: 250000, date: ym(0, 8), category: 'transportasi', wallet: 'Tunai', note: 'BBM & Servis Ringan', createdAt: baseTs - 7000 },
      { id: 'tx-7', type: 'expense', amount: 300000, date: ym(0, 10), category: 'hiburan', wallet: 'OVO', note: 'Nonton & Langganan Streaming', createdAt: baseTs - 6000 },
      { id: 'tx-8', type: 'income', amount: 7500000, date: ym(-1, 1), category: 'gaji', wallet: 'Rekening BCA', note: 'Gaji Bulan Lalu', createdAt: baseTs - 5000 },
      { id: 'tx-9', type: 'expense', amount: 1200000, date: ym(-1, 7), category: 'makanan', wallet: 'GoPay', note: 'Konsumsi Bulanan', createdAt: baseTs - 4000 },
      { id: 'tx-10', type: 'expense', amount: 750000, date: ym(-1, 12), category: 'tagihan', wallet: 'Rekening BCA', note: 'Tagihan Rutin', createdAt: baseTs - 3000 },
      { id: 'tx-11', type: 'expense', amount: 900000, date: ym(-1, 18), category: 'belanja', wallet: 'Rekening Mandiri', note: 'Perlengkapan Rumah', createdAt: baseTs - 2000 },
      { id: 'tx-12', type: 'income', amount: 7200000, date: ym(-2, 1), category: 'gaji', wallet: 'Rekening BCA', note: 'Gaji 2 Bulan Lalu', createdAt: baseTs - 1000 },
      { id: 'tx-13', type: 'expense', amount: 3800000, date: ym(-2, 15), category: 'belanja', wallet: 'Rekening BCA', note: 'Pengeluaran Bulanan', createdAt: baseTs },
    ];
  },

  seedDemoData() {
    const demo = this.createDemoData();
    this.saveTransactions(demo);
    return demo;
  },

  exportToCSV(transactions, filenamePrefix = 'laporan-keuangan') {
    const headers = ['Tanggal', 'Tipe', 'Kategori', 'Dompet', 'Deskripsi', 'Nominal'];
    const rows = transactions.map((t) => {
      const cat = getCategoryMeta(t.type, t.category).name;
      const tipe = t.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
      return [
        csvEscape(t.date || ''),
        csvEscape(tipe),
        csvEscape(cat),
        csvEscape(t.wallet || ''),
        csvEscape(t.note || ''),
        Number(t.amount) || 0,
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    this._triggerDownload(blob, `${filenamePrefix}-${getLocalDateString()}.csv`);
  },

  async exportToExcel(transactions, options = {}) {
    const {
      filenamePrefix = 'riwayat-transaksi',
      periodLabel = 'Semua Periode',
    } = options;

    const sorted = [...transactions].sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });

    let totalIncome = 0;
    let totalExpense = 0;
    const categorySummaryMap = new Map();

    const rowsData = sorted.map((tx, idx) => {
      const amount = Number(tx.amount) || 0;
      const isIncome = tx.type === 'income';
      const incomeVal = isIncome ? amount : 0;
      const expenseVal = isIncome ? 0 : amount;
      const netVal = isIncome ? amount : -amount;
      const catName = getCategoryMeta(tx.type, tx.category).name;
      const tipeLabel = isIncome ? 'Pemasukan' : 'Pengeluaran';

      totalIncome += incomeVal;
      totalExpense += expenseVal;

      const summaryKey = `${tx.type}:${catName}`;
      const prev = categorySummaryMap.get(summaryKey) || {
        typeLabel: tipeLabel,
        categoryName: catName,
        count: 0,
        total: 0,
      };
      prev.count += 1;
      prev.total += amount;
      categorySummaryMap.set(summaryKey, prev);

      return [
        idx + 1,
        tx.date || '',
        tipeLabel,
        catName,
        tx.wallet || '',
        tx.note || '',
        incomeVal,
        expenseVal,
        netVal,
      ];
    });

    const netBalance = totalIncome - totalExpense;
    const dateStamp = getLocalDateString();

    try {
      const XLSX = await loadSheetJS();

      const txHeaders = [
        'No',
        'Tanggal',
        'Tipe',
        'Kategori',
        'Dompet / Metode',
        'Deskripsi',
        'Pemasukan (Rp)',
        'Pengeluaran (Rp)',
        'Nominal Bersih (Rp)',
      ];
      const txAoa = [
        txHeaders,
        ...rowsData,
        [],
        ['', '', '', '', '', 'TOTAL', totalIncome, totalExpense, netBalance],
      ];

      const wsTx = XLSX.utils.aoa_to_sheet(txAoa);
      wsTx['!cols'] = [
        { wch: 5 },
        { wch: 13 },
        { wch: 14 },
        { wch: 22 },
        { wch: 20 },
        { wch: 34 },
        { wch: 18 },
        { wch: 18 },
        { wch: 20 },
      ];

      // Format angka Rupiah di kolom Pemasukan, Pengeluaran, Nominal Bersih
      const totalRowIndex = rowsData.length + 2; // 0=header, 1..n=data, n+1=blank, n+2=TOTAL
      for (let r = 1; r <= totalRowIndex; r++) {
        if (r === rowsData.length + 1) continue;
        [6, 7, 8].forEach((c) => {
          const ref = XLSX.utils.encode_cell({ r, c });
          if (wsTx[ref] && typeof wsTx[ref].v === 'number') {
            wsTx[ref].z = '#,##0';
          }
        });
      }

      const categoryRows = [...categorySummaryMap.values()]
        .sort((a, b) => b.total - a.total)
        .map((item) => [item.typeLabel, item.categoryName, item.count, item.total]);

      const summaryAoa = [
        ['Ringkasan Laporan Keuangan DompetKu', ''],
        ['Aplikasi', 'DompetKu'],
        ['Periode', periodLabel],
        ['Tanggal Ekspor', dateStamp],
        ['Jumlah Transaksi', sorted.length],
        ['Total Pemasukan (Rp)', totalIncome],
        ['Total Pengeluaran (Rp)', totalExpense],
        ['Saldo Bersih (Rp)', netBalance],
        [],
        ['Ringkasan per Kategori', '', '', ''],
        ['Tipe', 'Kategori', 'Jumlah Transaksi', 'Total (Rp)'],
        ...categoryRows,
      ];

      const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
      wsSummary['!cols'] = [
        { wch: 26 },
        { wch: 26 },
        { wch: 18 },
        { wch: 20 },
      ];
      [5, 6, 7].forEach((r) => {
        const ref = XLSX.utils.encode_cell({ r, c: 1 });
        if (wsSummary[ref] && typeof wsSummary[ref].v === 'number') {
          wsSummary[ref].z = '#,##0';
        }
      });
      for (let r = 11; r < 11 + categoryRows.length; r++) {
        const ref = XLSX.utils.encode_cell({ r, c: 3 });
        if (wsSummary[ref] && typeof wsSummary[ref].v === 'number') {
          wsSummary[ref].z = '#,##0';
        }
      }

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsTx, 'Riwayat Transaksi');
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

      XLSX.writeFile(wb, `${filenamePrefix}-${dateStamp}.xlsx`);
      return { format: 'xlsx', count: sorted.length };
    } catch (err) {
      console.warn('SheetJS tidak tersedia, menggunakan fallback .xls:', err);

      const tableRowsHtml = rowsData
        .map(
          (row) => `
          <tr>
            <td>${row[0]}</td>
            <td>${escapeXmlHtml(row[1])}</td>
            <td>${escapeXmlHtml(row[2])}</td>
            <td>${escapeXmlHtml(row[3])}</td>
            <td>${escapeXmlHtml(row[4])}</td>
            <td>${escapeXmlHtml(row[5])}</td>
            <td>${row[6]}</td>
            <td>${row[7]}</td>
            <td>${row[8]}</td>
          </tr>`
        )
        .join('');

      const htmlDoc = `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"></head>
<body>
  <table border="1">
    <thead>
      <tr>
        <th colspan="9">Laporan Riwayat Transaksi DompetKu — ${escapeXmlHtml(periodLabel)}</th>
      </tr>
      <tr>
        <th>No</th>
        <th>Tanggal</th>
        <th>Tipe</th>
        <th>Kategori</th>
        <th>Dompet / Metode</th>
        <th>Deskripsi</th>
        <th>Pemasukan (Rp)</th>
        <th>Pengeluaran (Rp)</th>
        <th>Nominal Bersih (Rp)</th>
      </tr>
    </thead>
    <tbody>
      ${tableRowsHtml}
      <tr>
        <td colspan="6"><strong>TOTAL</strong></td>
        <td><strong>${totalIncome}</strong></td>
        <td><strong>${totalExpense}</strong></td>
        <td><strong>${netBalance}</strong></td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

      const blob = new Blob([htmlDoc], {
        type: 'application/vnd.ms-excel;charset=utf-8;',
      });
      this._triggerDownload(blob, `${filenamePrefix}-${dateStamp}.xls`);
      return { format: 'xls', count: sorted.length };
    }
  },

  async exportDebtsToExcel(debts) {
    const dateStamp = getLocalDateString();
    const filenamePrefix = 'daftar-hutang-paylater';
    let totalAmountAll = 0;
    let totalPaidAll = 0;
    let totalRemainingAll = 0;

    const rowsData = debts.map((d, idx) => {
      const total = Math.max(0, Number(d.totalAmount) || 0);
      const paid = Math.min(total, Math.max(0, Number(d.paidAmount) || 0));
      const remaining = Math.max(0, total - paid);
      const status = remaining <= 0 ? 'Lunas' : 'Belum Lunas';

      totalAmountAll += total;
      totalPaidAll += paid;
      totalRemainingAll += remaining;

      return [
        idx + 1,
        d.provider || '-',
        d.title || '-',
        total,
        paid,
        remaining,
        d.dueDate || '-',
        status,
        d.installmentNote || '-',
        d.note || '-',
      ];
    });

    const headers = [
      'No',
      'Penyedia / Platform',
      'Nama Tagihan',
      'Total Tagihan (Rp)',
      'Sudah Dibayar (Rp)',
      'Sisa Tagihan (Rp)',
      'Jatuh Tempo',
      'Status',
      'Cicilan / Tenor',
      'Catatan',
    ];

    try {
      const XLSX = await loadSheetJS();
      const aoa = [
        headers,
        ...rowsData,
        [],
        ['', '', 'TOTAL', totalAmountAll, totalPaidAll, totalRemainingAll, '', '', '', ''],
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 24 },
        { wch: 26 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 14 },
        { wch: 14 },
        { wch: 20 },
        { wch: 28 },
      ];
      const totalRowIndex = rowsData.length + 2;
      for (let r = 1; r <= totalRowIndex; r++) {
        if (r === rowsData.length + 1) continue;
        [3, 4, 5].forEach((c) => {
          const ref = XLSX.utils.encode_cell({ r, c });
          if (ws[ref] && typeof ws[ref].v === 'number') {
            ws[ref].z = '#,##0';
          }
        });
      }

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Hutang & PayLater');
      XLSX.writeFile(wb, `${filenamePrefix}-${dateStamp}.xlsx`);
      return { format: 'xlsx', count: debts.length };
    } catch (err) {
      console.warn('SheetJS tidak tersedia, menggunakan fallback .xls:', err);
      const bodyRows = rowsData
        .map(
          (row) => `
          <tr>
            <td>${row[0]}</td>
            <td>${escapeXmlHtml(row[1])}</td>
            <td>${escapeXmlHtml(row[2])}</td>
            <td>${row[3]}</td>
            <td>${row[4]}</td>
            <td>${row[5]}</td>
            <td>${escapeXmlHtml(row[6])}</td>
            <td>${escapeXmlHtml(row[7])}</td>
            <td>${escapeXmlHtml(row[8])}</td>
            <td>${escapeXmlHtml(row[9])}</td>
          </tr>`
        )
        .join('');

      const htmlDoc = `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"></head>
<body>
  <table border="1">
    <thead>
      <tr><th colspan="10">Daftar Hutang &amp; PayLater DompetKu</th></tr>
      <tr>${headers.map((h) => `<th>${escapeXmlHtml(h)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${bodyRows}
      <tr>
        <td colspan="3"><strong>TOTAL</strong></td>
        <td><strong>${totalAmountAll}</strong></td>
        <td><strong>${totalPaidAll}</strong></td>
        <td><strong>${totalRemainingAll}</strong></td>
        <td colspan="4"></td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

      const blob = new Blob([htmlDoc], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      this._triggerDownload(blob, `${filenamePrefix}-${dateStamp}.xls`);
      return { format: 'xls', count: debts.length };
    }
  },

  exportToJSON(transactions, budgets, debts = []) {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'DompetKu',
      transactions,
      budgets,
      debts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    this._triggerDownload(blob, `backup-dompetku-${getLocalDateString()}.json`);
  },

  _triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
