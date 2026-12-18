/**
 * Konfigurasi Kategori, Dompet, Warna, dan Utilitas Format Rupiah & Tanggal
 */
export const APP_CONFIG = {
  STORAGE_KEY_TX: 'dompetku_transactions_v1',
  STORAGE_KEY_BUDGET: 'dompetku_budgets_v1',
  STORAGE_KEY_DEBTS: 'dompetku_debts_v1',
  STORAGE_KEY_THEME: 'dompetku_theme_v1',

  CATEGORIES: {
    expense: [
      { id: 'makanan', name: 'Makanan & Minuman', icon: '🍽️', color: '#ef4444' },
      { id: 'transportasi', name: 'Transportasi', icon: '🚗', color: '#f97316' },
      { id: 'tagihan', name: 'Tagihan & Utilitas', icon: '⚡', color: '#eab308' },
      { id: 'belanja', name: 'Belanja Harian', icon: '🛒', color: '#8b5cf6' },
      { id: 'kesehatan', name: 'Kesehatan', icon: '💊', color: '#ec4899' },
      { id: 'hiburan', name: 'Hiburan & Hobi', icon: '🎬', color: '#06b6d4' },
      { id: 'pendidikan', name: 'Pendidikan', icon: '📚', color: '#3b82f6' },
      { id: 'hutang', name: 'Bayar Hutang / PayLater', icon: '💳', color: '#dc2626' },
      { id: 'lainnya_out', name: 'Pengeluaran Lain', icon: '📦', color: '#64748b' },
    ],
    income: [
      { id: 'gaji', name: 'Gaji / Upah', icon: '💼', color: '#10b981' },
      { id: 'bisnis', name: 'Usaha / Freelance', icon: '💻', color: '#14b8a6' },
      { id: 'investasi', name: 'Dividen / Investasi', icon: '📈', color: '#22c55e' },
      { id: 'hadiah', name: 'Bonus / Hadiah', icon: '🎁', color: '#84cc16' },
      { id: 'lainnya_in', name: 'Pemasukan Lain', icon: '💰', color: '#0ea5e9' },
    ],
  },

  WALLETS: [
    'Tunai',
    'Rekening BCA',
    'Rekening Mandiri',
    'Rekening BRI',
    'ShopeePay',
    'GoPay',
    'OVO',
    'DANA',
    'QRIS / E-Wallet Lain',
  ],

  DEBT_PROVIDERS: [
    'SPayLater (ShopeePay)',
    'SPinjam (Shopee)',
    'GoPay Later',
    'Kredivo',
    'Akulaku',
    'TikTok PayLater',
    'OVO PayLater',
    'Kartu Kredit',
    'Pinjaman Bank / KTA',
    'Hutang Pribadi / Teman',
    'PayLater / Hutang Lainnya',
  ],

  DEFAULT_BUDGETS: {
    makanan: 1500000,
    transportasi: 600000,
    tagihan: 800000,
    belanja: 1000000,
    kesehatan: 300000,
    hiburan: 500000,
    pendidikan: 400000,
    hutang: 0,
    lainnya_out: 300000,
  },
};

export function getLocalYearMonth(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function getCategoryMeta(type, categoryId) {
  const list = APP_CONFIG.CATEGORIES[type] || [];
  return (
    list.find((c) => c.id === categoryId) || {
      id: categoryId,
      name: categoryId || 'Lainnya',
      icon: '🏷️',
      color: '#64748b',
    }
  );
}

export function getAllCategories() {
  return [...APP_CONFIG.CATEGORIES.expense, ...APP_CONFIG.CATEGORIES.income];
}

export function formatMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return '-';
  const [y, m] = ym.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export function formatDateID(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
