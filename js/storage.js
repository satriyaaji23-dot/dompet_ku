/**
 * Manajemen Penyimpanan Lokal (LocalStorage), Data Simulasi, dan Export/Import
 */
import { APP_CONFIG, getCategoryMeta, getLocalDateString } from './config.js';

function csvEscape(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export const StorageService = {
  hasLocalData() {
    try {
      const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY_TX);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0;
    } catch {
      return false;
    }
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

  exportToCSV(transactions) {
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
    this._triggerDownload(blob, `laporan-keuangan-${getLocalDateString()}.csv`);
  },

  exportToJSON(transactions, budgets) {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'DompetKu',
      transactions,
      budgets,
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
