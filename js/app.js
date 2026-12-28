/**
 * Controller Utama Aplikasi DompetKu (Mode Lokal & Cloud Firestore)
 */
import {
  APP_CONFIG,
  formatRupiah,
  getCategoryMeta,
  getAllCategories,
  formatMonthLabel,
  formatDateID,
  getLocalYearMonth,
  getLocalDateString,
} from './config.js';
import { StorageService } from './storage.js';
import { ChartRenderer } from './charts.js';
import { isFirebaseConfigured } from './firebase-config.js';
import { FirebaseService } from './firebase-service.js';
import { initPWA } from './pwa.js';
import { scanReceiptImage } from './receipt-scanner.js';

const LOCAL_MODE_KEY = 'dompetku_local_mode';
let receiptScanAbortController = null;
let receiptObjectUrl = null;
let receiptFocusTimer = null;

const AppState = {
  mode: 'local', // 'local' | 'cloud'
  user: null,
  firebaseConfigured: false,
  firebaseReady: false,
  unsubscribers: [],
  transactions: [],
  budgets: { ...APP_CONFIG.DEFAULT_BUDGETS },
  debts: [],
  selectedMonth: getLocalYearMonth(),
  activeTab: 'dashboard',
};

function syncBodyScrollLock() {
  const sidebarOpen = document.getElementById('sidebar')?.classList.contains('open');
  const modalOpen = Boolean(document.querySelector('.modal-overlay.open'));
  document.body.classList.toggle('no-scroll', Boolean(sidebarOpen || modalOpen));
}

function showAppContent() {
  document.getElementById('appLoadingSplash').hidden = true;
  document.getElementById('appLayout').hidden = false;
}

function goToLoginPage() {
  sessionStorage.removeItem(LOCAL_MODE_KEY);
  window.location.replace('login.html');
}

document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

async function initApp() {
  applyTheme(StorageService.getTheme());

  const monthInput = document.getElementById('monthFilter');
  monthInput.value = AppState.selectedMonth;

  if (window.location.protocol === 'file:') {
    document.getElementById('protocolBanner').hidden = false;
  }

  populateWalletSelect();
  populateFilterCategorySelect();
  populateDebtProviderSelect();
  bindEvents();

  initPWA({
    onInstalled: () => showToast('DompetKu berhasil dipasang di perangkat Anda!'),
  });

  const urlTab = new URLSearchParams(window.location.search).get('tab');
  const initialTab = ['dashboard', 'transaksi', 'anggaran', 'hutang', 'pengaturan'].includes(urlTab)
    ? urlTab
    : 'dashboard';
  switchTab(initialTab);

  const preferLocal = sessionStorage.getItem(LOCAL_MODE_KEY) === '1';
  AppState.firebaseConfigured = isFirebaseConfigured();

  if (!AppState.firebaseConfigured) {
    showAppContent();
    loadLocalMode();
    updateSyncStatusUI();
    return;
  }

  if (preferLocal) {
    AppState.firebaseReady = true;
    showAppContent();
    loadLocalMode();
    updateSyncStatusUI();
    return;
  }

  // Konfigurasi Firebase tersedia: inisialisasi SDK & dengarkan status auth
  const initRes = await FirebaseService.init();
  AppState.firebaseReady = initRes.ready;

  if (!initRes.ready) {
    showAppContent();
    loadLocalMode();
    updateSyncStatusUI();
    showToast('Gagal memuat Firebase SDK, beralih ke Mode Lokal.');
    return;
  }

  FirebaseService.onAuthChange(handleAuthStateChange);
}

function loadLocalMode() {
  clearSubscriptions();
  AppState.mode = 'local';
  AppState.transactions = StorageService.getTransactions();
  AppState.budgets = StorageService.getBudgets();
  AppState.debts = StorageService.getDebts();
  renderAll();
}

function clearSubscriptions() {
  AppState.unsubscribers.forEach((unsub) => {
    try {
      if (typeof unsub === 'function') unsub();
    } catch (e) {
      console.warn('Gagal melepas listener:', e);
    }
  });
  AppState.unsubscribers = [];
}

function handleAuthStateChange(user) {
  clearSubscriptions();

  if (user) {
    AppState.user = user;
    AppState.mode = 'cloud';
    showAppContent();
    updateSyncStatusUI();
    renderAll();

    const unsubTx = FirebaseService.subscribeTransactions(
      user.uid,
      (list) => {
        AppState.transactions = list;
        renderAll();
      },
      (err) => {
        showToast('Gagal sinkronisasi transaksi: ' + (err?.message || 'Periksa aturan Firestore.'));
      }
    );

    const unsubBudgets = FirebaseService.subscribeBudgets(
      user.uid,
      (budgets) => {
        AppState.budgets = budgets;
        renderBudgetSection();
      },
      (err) => {
        showToast('Gagal memuat anggaran: ' + (err?.message || 'Periksa aturan Firestore.'));
      }
    );

    const unsubDebts = FirebaseService.subscribeDebts(
      user.uid,
      (debts) => {
        AppState.debts = debts;
        renderDashboardDebtBanner();
        renderDebtSection();
      },
      (err) => {
        showToast('Gagal memuat daftar hutang: ' + (err?.message || 'Periksa aturan Firestore.'));
      }
    );

    AppState.unsubscribers.push(unsubTx, unsubBudgets, unsubDebts);
  } else {
    AppState.user = null;
    goToLoginPage();
  }
}

function updateSyncStatusUI() {
  const syncBadge = document.getElementById('syncBadge');
  const userInfo = document.getElementById('userInfo');
  const authActionBtn = document.getElementById('authActionBtn');
  const firebaseStatusDesc = document.getElementById('firebaseStatusDesc');
  const firebaseSetupGuide = document.getElementById('firebaseSetupGuide');
  const migrateLocalBtn = document.getElementById('migrateLocalBtn');
  const settingsAuthBtn = document.getElementById('settingsAuthBtn');

  if (AppState.mode === 'cloud' && AppState.user) {
    const label = AppState.user.displayName || AppState.user.email || 'Pengguna';
    syncBadge.textContent = 'Cloud Sync';
    syncBadge.classList.remove('local');
    syncBadge.classList.add('cloud');

    userInfo.textContent = label;
    userInfo.hidden = false;

    authActionBtn.textContent = 'Keluar Akun';
    firebaseStatusDesc.textContent = `Terhubung ke Cloud Firestore sebagai ${label}. Semua transaksi, anggaran, dan tagihan tersimpan otomatis secara real-time.`;
    firebaseSetupGuide.hidden = true;
    migrateLocalBtn.hidden = !StorageService.hasLocalData();
    settingsAuthBtn.hidden = true;
  } else if (AppState.firebaseConfigured && AppState.firebaseReady) {
    syncBadge.textContent = 'Mode Lokal';
    syncBadge.classList.remove('cloud');
    syncBadge.classList.add('local');

    userInfo.textContent = 'Belum masuk akun';
    userInfo.hidden = false;

    authActionBtn.textContent = 'Masuk / Daftar';
    firebaseStatusDesc.textContent = 'Firebase siap digunakan, tetapi Anda sedang memakai Mode Lokal. Masuk akun untuk sinkronisasi ke Cloud Firestore.';
    firebaseSetupGuide.hidden = true;
    migrateLocalBtn.hidden = true;
    settingsAuthBtn.hidden = false;
  } else {
    syncBadge.textContent = 'Mode Lokal';
    syncBadge.classList.remove('cloud');
    syncBadge.classList.add('local');

    userInfo.hidden = true;
    authActionBtn.textContent = 'Setup Firebase';
    firebaseStatusDesc.textContent = 'Mode Lokal aktif (LocalStorage). Isi konfigurasi Firebase di js/firebase-config.js untuk mengaktifkan sinkronisasi Cloud Firestore & Login akun.';
    firebaseSetupGuide.hidden = false;
    migrateLocalBtn.hidden = true;
    settingsAuthBtn.hidden = true;
  }
}

function toggleMobileSidebar(forceOpen = null) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const shouldOpen = forceOpen !== null ? forceOpen : !sidebar.classList.contains('open');
  sidebar.classList.toggle('open', shouldOpen);
  backdrop.classList.toggle('open', shouldOpen);
  syncBodyScrollLock();
}

function bindEvents() {
  // Navigasi Sidebar & Bottom Nav Mobile
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
      toggleMobileSidebar(false);
    });
  });

  document.querySelectorAll('.bottom-nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  // Tombol shortcut antar tab
  document.querySelectorAll('[data-go-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goTab));
  });

  // Toggle sidebar mobile, tombol tutup & backdrop
  document.getElementById('menuToggle').addEventListener('click', () => {
    toggleMobileSidebar();
  });
  document.getElementById('closeSidebarBtn').addEventListener('click', () => {
    toggleMobileSidebar(false);
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    toggleMobileSidebar(false);
  });

  // Aksi Auth di Sidebar & Pengaturan
  document.getElementById('authActionBtn').addEventListener('click', async () => {
    toggleMobileSidebar(false);
    if (AppState.mode === 'cloud' && AppState.user) {
      const ok = await showConfirmDialog({
        title: 'Keluar Akun',
        message: 'Apakah Anda yakin ingin keluar dari akun Firebase ini?',
        confirmText: 'Keluar',
        danger: true,
      });
      if (ok) {
        await FirebaseService.logout();
        goToLoginPage();
      }
    } else if (AppState.firebaseConfigured && AppState.firebaseReady) {
      goToLoginPage();
    } else {
      switchTab('pengaturan');
      showToast('Isi konfigurasi Firebase di js/firebase-config.js terlebih dahulu.');
    }
  });

  document.getElementById('settingsAuthBtn').addEventListener('click', () => {
    goToLoginPage();
  });

  document.getElementById('migrateLocalBtn').addEventListener('click', handleMigrateLocalData);

  // Toggle Tema Gelap / Terang
  document.getElementById('themeToggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    StorageService.saveTheme(next);
    renderCharts();
  });

  // Filter Bulan & Tombol Stepper
  document.getElementById('monthFilter').addEventListener('change', (e) => {
    if (e.target.value && /^\d{4}-\d{2}$/.test(e.target.value)) {
      AppState.selectedMonth = e.target.value;
      renderAll();
    } else {
      e.target.value = AppState.selectedMonth;
    }
  });
  document.getElementById('prevMonthBtn').addEventListener('click', () => shiftSelectedMonth(-1));
  document.getElementById('nextMonthBtn').addEventListener('click', () => shiftSelectedMonth(1));

  // Tombol tambah di header HP
  document.getElementById('mobileFab').addEventListener('click', () => {
    if (AppState.activeTab === 'hutang') openDebtModal();
    else openModal();
  });

  // Modal Konfirmasi Kustom
  document.getElementById('confirmCancelBtn').addEventListener('click', () => closeConfirmDialog(false));
  document.getElementById('confirmOkBtn').addEventListener('click', () => closeConfirmDialog(true));
  document.getElementById('confirmModal').addEventListener('click', (e) => {
    if (e.target.id === 'confirmModal') closeConfirmDialog(false);
  });

  // Modal Transaksi
  document.getElementById('openScanModalBtn').addEventListener('click', () => openModal(null, { focusScan: true }));
  document.getElementById('mobileScanBtn').addEventListener('click', () => openModal(null, { focusScan: true }));
  document.getElementById('openAddModalBtn').addEventListener('click', () => openModal());
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
  document.getElementById('txModal').addEventListener('click', (e) => {
    if (e.target.id === 'txModal') closeModal();
  });

  // Scan Struk Pembayaran (AI)
  document.getElementById('scanReceiptCameraBtn').addEventListener('click', () => {
    document.getElementById('receiptCameraInput').click();
  });
  document.getElementById('scanReceiptGalleryBtn').addEventListener('click', () => {
    document.getElementById('receiptGalleryInput').click();
  });
  document.getElementById('receiptCameraInput').addEventListener('change', handleReceiptFileSelected);
  document.getElementById('receiptGalleryInput').addEventListener('change', handleReceiptFileSelected);
  document.getElementById('clearReceiptBtn').addEventListener('click', resetReceiptScannerUI);

  // Switch tipe transaksi di modal
  document.querySelectorAll('.type-btn').forEach((btn) => {
    btn.addEventListener('click', () => setModalType(btn.dataset.type));
  });

  // Submit form transaksi
  document.getElementById('txForm').addEventListener('submit', handleTxSubmit);

  // Delegasi klik Edit / Hapus pada tabel transaksi
  document.getElementById('transactionsTableBody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'edit') editTransaction(id);
    else if (action === 'delete') deleteTransaction(id);
  });

  document.querySelectorAll('.filter-toggle').forEach((button) => {
    const bar = button.closest('.filter-bar');
    const updateLabel = () => {
      const count = [...bar.querySelectorAll('select')].filter((el) => el.value !== 'all').length;
      button.textContent = count ? `Filter (${count})` : 'Filter';
    };
    button.addEventListener('click', () => {
      button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
    });
    bar.addEventListener('change', updateLabel);
    bar.addEventListener('click', (event) => {
      if (event.target.closest('button:not(.filter-toggle)')) updateLabel();
    });
    updateLabel();
  });

  // Filter halaman Transaksi
  document.getElementById('searchInput').addEventListener('input', renderTransactionsTable);
  ['typeFilter', 'categoryFilter'].forEach((id) => {
    document.getElementById(id).addEventListener('change', renderTransactionsTable);
  });

  document.getElementById('resetFiltersBtn').addEventListener('click', () => {
    document.getElementById('searchInput').value = '';
    document.getElementById('typeFilter').value = 'all';
    document.getElementById('categoryFilter').value = 'all';
    renderTransactionsTable();
  });

  // Menu Ekspor Excel di Riwayat Transaksi
  const exportBtn = document.getElementById('txExportMenuBtn');
  const exportDropdown = document.getElementById('txExportDropdown');

  exportBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = exportDropdown.hidden;
    exportDropdown.hidden = !isHidden;
    exportBtn.setAttribute('aria-expanded', String(isHidden));
  });

  exportDropdown.addEventListener('click', (e) => {
    const option = e.target.closest('button[data-export]');
    if (!option) return;
    closeExportDropdown();
    handleTxExport(option.dataset.export);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#txExportMenuWrap')) {
      closeExportDropdown();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeConfirmDialog(false);
      closeExportDropdown();
      closeModal();
      closeDebtModal();
      closeDebtPayModal();
      toggleMobileSidebar(false);
    }
  });

  // Simpan Anggaran (tombol & tekan Enter pada form)
  document.getElementById('saveBudgetsBtn').addEventListener('click', handleSaveBudgets);
  document.getElementById('budgetForm').addEventListener('submit', (e) => {
    e.preventDefault();
    handleSaveBudgets();
  });

  // Hutang & PayLater
  document.getElementById('openAddDebtModalBtn').addEventListener('click', () => openDebtModal());
  document.getElementById('closeDebtModalBtn').addEventListener('click', closeDebtModal);
  document.getElementById('cancelDebtModalBtn').addEventListener('click', closeDebtModal);
  document.getElementById('debtModal').addEventListener('click', (e) => {
    if (e.target.id === 'debtModal') closeDebtModal();
  });
  document.getElementById('debtForm').addEventListener('submit', handleDebtSubmit);

  document.getElementById('closeDebtPayModalBtn').addEventListener('click', closeDebtPayModal);
  document.getElementById('cancelDebtPayModalBtn').addEventListener('click', closeDebtPayModal);
  document.getElementById('debtPayModal').addEventListener('click', (e) => {
    if (e.target.id === 'debtPayModal') closeDebtPayModal();
  });
  document.getElementById('debtPayForm').addEventListener('submit', handleDebtPaySubmit);
  document.getElementById('payFullBtn').addEventListener('click', () => {
    const id = document.getElementById('payDebtId').value;
    const debt = AppState.debts.find((d) => d.id === id);
    if (!debt) return;
    const remaining = Math.max(0, (Number(debt.totalAmount) || 0) - (Number(debt.paidAmount) || 0));
    document.getElementById('payAmount').value = remaining;
  });

  document.getElementById('debtSearchInput').addEventListener('input', renderDebtSection);
  ['debtProviderFilter', 'debtStatusFilter'].forEach((id) => {
    document.getElementById(id).addEventListener('change', renderDebtSection);
  });

  document.getElementById('resetDebtFiltersBtn').addEventListener('click', () => {
    document.getElementById('debtSearchInput').value = '';
    document.getElementById('debtProviderFilter').value = 'all';
    document.getElementById('debtStatusFilter').value = 'all';
    renderDebtSection();
  });

  document.getElementById('debtsListContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-debt-action]');
    if (!btn) return;
    const { debtAction, id } = btn.dataset;
    if (debtAction === 'pay') openDebtPayModal(id);
    else if (debtAction === 'edit') {
      const debt = AppState.debts.find((d) => d.id === id);
      if (debt) openDebtModal(debt);
    } else if (debtAction === 'delete') {
      deleteDebt(id);
    }
  });

  document.getElementById('exportDebtsExcelBtn').addEventListener('click', handleExportDebtsExcel);

  // Pengaturan & Backup
  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    StorageService.exportToCSV(AppState.transactions);
    showToast('File CSV berhasil diunduh.');
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    StorageService.exportToJSON(AppState.transactions, AppState.budgets, AppState.debts);
    showToast('File backup JSON berhasil diunduh.');
  });

  document.getElementById('importJsonBtn').addEventListener('click', () => {
    document.getElementById('importJsonInput').click();
  });

  document.getElementById('importJsonInput').addEventListener('change', handleImportJson);
  document.getElementById('loadDemoBtn').addEventListener('click', handleLoadDemo);
  document.getElementById('clearAllDataBtn').addEventListener('click', handleClearAllData);

  // Re-render grafik saat ukuran jendela / orientasi layar berubah
  let resizeTimer;
  const scheduleChartRedraw = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (AppState.activeTab === 'dashboard') renderCharts();
    }, 120);
  };
  window.addEventListener('resize', scheduleChartRedraw);
  window.addEventListener('orientationchange', scheduleChartRedraw);
}

/* Tema & Navigasi */
let confirmResolver = null;

function showConfirmDialog({
  title = 'Konfirmasi',
  message = 'Apakah Anda yakin?',
  confirmText = 'Ya, Lanjutkan',
  danger = false,
} = {}) {
  if (confirmResolver) {
    confirmResolver(false);
    confirmResolver = null;
  }

  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;

  const okBtn = document.getElementById('confirmOkBtn');
  okBtn.textContent = confirmText;
  okBtn.classList.toggle('btn-danger', danger);
  okBtn.classList.toggle('btn-primary', !danger);

  const modal = document.getElementById('confirmModal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  syncBodyScrollLock();

  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

function closeConfirmDialog(result) {
  const modal = document.getElementById('confirmModal');
  if (!modal || !modal.classList.contains('open')) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  syncBodyScrollLock();
  if (confirmResolver) {
    const resolve = confirmResolver;
    confirmResolver = null;
    resolve(Boolean(result));
  }
}

function shiftSelectedMonth(deltaMonths) {
  const [y, m] = AppState.selectedMonth.split('-').map(Number);
  const nextDate = new Date(y, m - 1 + deltaMonths, 1);
  AppState.selectedMonth = getLocalYearMonth(nextDate);
  document.getElementById('monthFilter').value = AppState.selectedMonth;
  renderAll();
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('themeToggle');
  const isDark = theme === 'dark';
  btn.innerHTML = isDark
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-14.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41"/></svg><span>Mode Terang</span>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><span>Mode Gelap</span>';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0f172a' : '#1d4ed8');
}

function switchTab(tabName) {
  AppState.activeTab = tabName;
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.tab === tabName);
  });
  document.querySelectorAll('.bottom-nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `tab-${tabName}`);
  });

  const titles = {
    dashboard: ['Dashboard Keuangan', 'Ringkasan arus kas dan kesehatan finansial Anda'],
    transaksi: ['Daftar Transaksi', 'Kelola, cari, dan filter seluruh pemasukan serta pengeluaran'],
    anggaran: ['Anggaran Bulanan', 'Pantau batas pengeluaran tiap kategori'],
    hutang: ['Hutang & PayLater', 'Pantau tagihan SPayLater, cicilan, jatuh tempo, dan progres pelunasan'],
    pengaturan: ['Data & Backup', 'Sinkronisasi Firebase, ekspor laporan CSV, dan cadangkan data Anda'],
  };

  document.getElementById('pageTitle').textContent = titles[tabName][0];
  document.getElementById('pageSubtitle').textContent = titles[tabName][1];

  const showMonthPicker = ['dashboard', 'transaksi', 'anggaran'].includes(tabName);
  document.getElementById('monthPickerWrap').hidden = !showMonthPicker;
  document.getElementById('openAddModalBtn').hidden = ['hutang', 'pengaturan'].includes(tabName);

  const fab = document.getElementById('mobileFab');
  if (fab) {
    const showFab = ['dashboard', 'transaksi', 'hutang'].includes(tabName);
    fab.hidden = !showFab;
    fab.setAttribute(
      'aria-label',
      tabName === 'hutang' ? 'Tambah hutang / PayLater' : 'Tambah transaksi'
    );
  }

  toggleMobileSidebar(false);
  window.scrollTo({ top: 0, behavior: 'auto' });

  if (tabName === 'dashboard') {
    requestAnimationFrame(() => renderCharts());
  }
}

function getMonthTransactions() {
  return AppState.transactions
    .filter((t) => String(t.date || '').startsWith(AppState.selectedMonth))
    .sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
}

function renderAll() {
  renderSummaryCards();
  renderDashboardDebtBanner();
  renderCharts();
  renderRecentTransactions();
  renderTransactionsTable();
  renderBudgetSection();
  renderDebtSection();
}

function renderSummaryCards() {
  let totalAllIncome = 0;
  let totalAllExpense = 0;

  AppState.transactions.forEach((t) => {
    if (t.type === 'income') totalAllIncome += Number(t.amount) || 0;
    else totalAllExpense += Number(t.amount) || 0;
  });

  const monthTx = getMonthTransactions();
  const monthIncList = monthTx.filter((t) => t.type === 'income');
  const monthExpList = monthTx.filter((t) => t.type === 'expense');

  const monthIncome = monthIncList.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const monthExpense = monthExpList.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const net = monthIncome - monthExpense;
  const savingsRate = monthIncome > 0 ? Math.round((net / monthIncome) * 100) : 0;

  document.getElementById('totalBalance').textContent = formatRupiah(totalAllIncome - totalAllExpense);
  document.getElementById('monthIncome').textContent = formatRupiah(monthIncome);
  document.getElementById('incomeCount').textContent = `${monthIncList.length} transaksi`;
  document.getElementById('monthExpense').textContent = formatRupiah(monthExpense);
  document.getElementById('expenseCount').textContent = `${monthExpList.length} transaksi`;
  const savingsEl = document.getElementById('savingsRate');
  savingsEl.textContent = `${savingsRate}%`;
  savingsEl.classList.toggle('is-positive', net > 0);
  savingsEl.classList.toggle('is-negative', net < 0);
  document.getElementById('netCashflow').textContent = `Arus kas bersih: ${formatRupiah(net)}`;
  document.getElementById('selectedPeriodBadge').textContent = formatMonthLabel(AppState.selectedMonth);
}

function renderCharts() {
  const cashflowCanvas = document.getElementById('cashflowChart');
  const categoryCanvas = document.getElementById('categoryChart');
  const legendEl = document.getElementById('categoryLegend');

  const monthExpenses = getMonthTransactions().filter((t) => t.type === 'expense');

  ChartRenderer.drawCashflowBarChart(cashflowCanvas, AppState.transactions, AppState.selectedMonth);
  ChartRenderer.drawCategoryDonutChart(categoryCanvas, legendEl, monthExpenses);
}

function renderRecentTransactions() {
  const container = document.getElementById('recentTransactions');
  const list = getMonthTransactions().slice(0, 5);

  if (list.length === 0) {
    container.innerHTML = '<div class="empty-state">Belum ada transaksi di periode ini.</div>';
    return;
  }

  container.innerHTML = list
    .map((tx) => {
      const cat = getCategoryMeta(tx.type, tx.category);
      const sign = tx.type === 'income' ? '+' : '-';
      return `
        <div class="tx-item ${tx.type}">
          <div class="tx-left">
            <div class="tx-icon">${cat.icon}</div>
            <div>
              <div class="tx-title">${escapeHtml(tx.note)}</div>
              <div class="tx-sub">${escapeHtml(cat.name)} • ${escapeHtml(tx.wallet)} • ${formatDateID(tx.date)}</div>
            </div>
          </div>
          <div class="tx-amount ${tx.type}">${sign}${formatRupiah(tx.amount)}</div>
        </div>
      `;
    })
    .join('');
}

function getFilteredTransactions() {
  const keyword = document.getElementById('searchInput').value.trim().toLowerCase();
  const typeVal = document.getElementById('typeFilter').value;
  const catVal = document.getElementById('categoryFilter').value;

  return getMonthTransactions().filter((tx) => {
    if (typeVal !== 'all' && tx.type !== typeVal) return false;
    if (catVal !== 'all' && tx.category !== catVal) return false;
    if (keyword) {
      const catName = getCategoryMeta(tx.type, tx.category).name.toLowerCase();
      const match =
        String(tx.note || '').toLowerCase().includes(keyword) ||
        String(tx.wallet || '').toLowerCase().includes(keyword) ||
        catName.includes(keyword);
      if (!match) return false;
    }
    return true;
  });
}

function closeExportDropdown() {
  const exportBtn = document.getElementById('txExportMenuBtn');
  const exportDropdown = document.getElementById('txExportDropdown');
  if (exportDropdown) exportDropdown.hidden = true;
  if (exportBtn) exportBtn.setAttribute('aria-expanded', 'false');
}

async function handleTxExport(exportMode) {
  let list = [];
  let filenamePrefix = 'riwayat-transaksi';
  let periodLabel = formatMonthLabel(AppState.selectedMonth);

  if (exportMode === 'filtered-xlsx' || exportMode === 'filtered-csv') {
    list = getFilteredTransactions();
    filenamePrefix = `transaksi-${AppState.selectedMonth}-terfilter`;
  } else if (exportMode === 'month-xlsx') {
    list = getMonthTransactions();
    filenamePrefix = `transaksi-${AppState.selectedMonth}`;
  } else if (exportMode === 'all-xlsx') {
    list = [...AppState.transactions];
    filenamePrefix = 'transaksi-semua-periode';
    periodLabel = 'Semua Periode';
  }

  if (list.length === 0) {
    showToast('Tidak ada data transaksi untuk diekspor.');
    return;
  }

  if (exportMode === 'filtered-csv') {
    StorageService.exportToCSV(list, filenamePrefix);
    showToast(`${list.length} transaksi berhasil diekspor ke CSV.`);
    return;
  }

  const exportBtn = document.getElementById('txExportMenuBtn');
  const originalHtml = exportBtn.innerHTML;
  exportBtn.disabled = true;
  exportBtn.textContent = 'Menyiapkan Excel...';

  try {
    const res = await StorageService.exportToExcel(list, {
      filenamePrefix,
      periodLabel,
    });
    showToast(`${res.count} transaksi berhasil diekspor ke Excel (.${res.format}).`);
  } catch (err) {
    console.error('Gagal mengekspor Excel:', err);
    showToast('Gagal mengekspor file Excel.');
  } finally {
    exportBtn.disabled = false;
    exportBtn.innerHTML = originalHtml;
  }
}

function renderTransactionsTable() {
  const tbody = document.getElementById('transactionsTableBody');
  const filtered = getFilteredTransactions();
  const countBadge = document.getElementById('txCountBadge');

  if (countBadge) {
    countBadge.textContent = `${filtered.length} transaksi ditampilkan • ${formatMonthLabel(AppState.selectedMonth)}`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr class="empty-row">
        <td colspan="6" class="empty-state">Tidak ada transaksi yang cocok dengan filter.</td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((tx) => {
      const cat = getCategoryMeta(tx.type, tx.category);
      const sign = tx.type === 'income' ? '+' : '-';
      const safeId = escapeHtml(tx.id);
      return `
        <tr>
          <td data-label="Tanggal">${formatDateID(tx.date)}</td>
          <td data-label="Deskripsi"><strong>${escapeHtml(tx.note)}</strong></td>
          <td data-label="Kategori">${cat.icon} ${escapeHtml(cat.name)}</td>
          <td data-label="Dompet">${escapeHtml(tx.wallet)}</td>
          <td data-label="Nominal" class="text-right tx-amount ${tx.type}">${sign}${formatRupiah(tx.amount)}</td>
          <td data-label="Aksi" class="text-center">
            <div class="action-btns">
              <button type="button" class="btn btn-outline btn-sm" data-action="edit" data-id="${safeId}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${safeId}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderBudgetSection() {
  const formEl = document.getElementById('budgetForm');
  const detailedEl = document.getElementById('budgetDetailedList');
  const overviewEl = document.getElementById('budgetOverview');

  const monthExpenses = getMonthTransactions().filter((t) => t.type === 'expense');
  const spentMap = {};
  monthExpenses.forEach((t) => {
    spentMap[t.category] = (spentMap[t.category] || 0) + (Number(t.amount) || 0);
  });

  // Render form input anggaran
  formEl.innerHTML = APP_CONFIG.CATEGORIES.expense
    .map((cat) => {
      const val = AppState.budgets[cat.id] ?? 0;
      return `
        <div class="form-group">
          <label for="budget-${cat.id}">${cat.icon} ${escapeHtml(cat.name)}</label>
          <input type="number" inputmode="numeric" min="0" step="50000" id="budget-${cat.id}" data-budget-cat="${cat.id}" value="${val}" />
        </div>
      `;
    })
    .join('');

  // Render progress bar realisasi
  const itemsHtml = APP_CONFIG.CATEGORIES.expense.map((cat) => {
    const limit = Number(AppState.budgets[cat.id]) || 0;
    const spent = spentMap[cat.id] || 0;
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    const barWidth = Math.min(100, pct);
    const barClass = pct >= 100 ? 'progress-over' : pct >= 80 ? 'progress-warn' : 'progress-safe';

    return {
      pct,
      spent,
      html: `
        <div class="budget-item">
          <div class="budget-item-top">
            <span>${cat.icon} <strong>${escapeHtml(cat.name)}</strong></span>
            <span>${formatRupiah(spent)} / ${formatRupiah(limit)} (${pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${barClass}" style="width: ${barWidth}%"></div>
          </div>
        </div>
      `,
    };
  });

  detailedEl.innerHTML = itemsHtml.map((i) => i.html).join('');
  overviewEl.innerHTML = itemsHtml
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4)
    .map((i) => i.html)
    .join('');
}

async function handleSaveBudgets() {
  const inputs = document.querySelectorAll('[data-budget-cat]');
  const updated = {};
  inputs.forEach((inp) => {
    updated[inp.dataset.budgetCat] = Math.max(0, Number(inp.value) || 0);
  });

  const saveBtn = document.getElementById('saveBudgetsBtn');
  saveBtn.disabled = true;

  try {
    if (AppState.mode === 'cloud' && AppState.user) {
      await FirebaseService.saveBudgets(AppState.user.uid, updated);
    } else {
      StorageService.saveBudgets(updated);
    }
    AppState.budgets = updated;
    renderBudgetSection();
    showToast('Target anggaran berhasil disimpan.');
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan anggaran: ' + (err?.message || 'Terjadi kesalahan.'));
  } finally {
    saveBtn.disabled = false;
  }
}

/* Modal & CRUD */
function ensureSelectOption(selectEl, value) {
  if (!selectEl || !value) return;
  const exists = [...selectEl.options].some((opt) => opt.value === value);
  if (!exists) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    selectEl.appendChild(opt);
  }
  selectEl.value = value;
}

function revokeReceiptObjectUrl() {
  if (receiptObjectUrl) {
    URL.revokeObjectURL(receiptObjectUrl);
    receiptObjectUrl = null;
  }
}

function setReceiptScanButtonsDisabled(disabled) {
  const camBtn = document.getElementById('scanReceiptCameraBtn');
  const galBtn = document.getElementById('scanReceiptGalleryBtn');
  if (camBtn) camBtn.disabled = disabled;
  if (galBtn) galBtn.disabled = disabled;
}

function setReceiptScanStatus(state, title, meta = '') {
  const preview = document.getElementById('receiptPreview');
  const statusEl = document.getElementById('receiptScanStatus');
  const metaEl = document.getElementById('receiptScanMeta');
  if (!preview || !statusEl || !metaEl) return;

  preview.hidden = false;
  preview.classList.remove('is-loading', 'is-success', 'is-warning', 'is-error');
  if (state) preview.classList.add(`is-${state}`);

  statusEl.textContent = '';
  if (state === 'loading') {
    const spinner = document.createElement('span');
    spinner.className = 'receipt-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    statusEl.appendChild(spinner);
  }
  statusEl.appendChild(document.createTextNode(title));
  metaEl.textContent = meta;
}

function resetReceiptScannerUI() {
  if (receiptScanAbortController) {
    receiptScanAbortController.abort();
    receiptScanAbortController = null;
  }
  clearTimeout(receiptFocusTimer);
  revokeReceiptObjectUrl();

  const camInput = document.getElementById('receiptCameraInput');
  const galInput = document.getElementById('receiptGalleryInput');
  const preview = document.getElementById('receiptPreview');
  const img = document.getElementById('receiptPreviewImg');
  const box = document.getElementById('receiptScanBox');

  if (camInput) camInput.value = '';
  if (galInput) galInput.value = '';
  if (preview) {
    preview.hidden = true;
    preview.classList.remove('is-loading', 'is-success', 'is-warning', 'is-error');
  }
  if (img) img.removeAttribute('src');
  if (box) box.classList.remove('pulse-focus');

  ['txAmount', 'txDate', 'txCategory', 'txWallet', 'txNote'].forEach((id) => {
    document.getElementById(id)?.classList.remove('ai-filled');
  });

  setReceiptScanButtonsDisabled(false);
}

function highlightAiFilledFields(ids) {
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('ai-filled');
    setTimeout(() => el.classList.remove('ai-filled'), 1600);
  });
}

async function handleReceiptFileSelected(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  if (receiptScanAbortController) {
    receiptScanAbortController.abort();
  }
  const controller = new AbortController();
  receiptScanAbortController = controller;

  revokeReceiptObjectUrl();
  const img = document.getElementById('receiptPreviewImg');
  receiptObjectUrl = URL.createObjectURL(file);
  if (img) img.src = receiptObjectUrl;

  setReceiptScanButtonsDisabled(true);
  setReceiptScanStatus('loading', 'Membaca struk dengan AI...', 'Mohon tunggu sebentar');

  try {
    const { data, previewUrl } = await scanReceiptImage(file, { signal: controller.signal });
    if (receiptScanAbortController !== controller) return;

    if (img && previewUrl) {
      img.src = previewUrl;
      revokeReceiptObjectUrl();
    }

    setModalType(data.type === 'income' ? 'income' : 'expense');

    const filledIds = [];
    if (data.amount > 0) {
      document.getElementById('txAmount').value = data.amount;
      filledIds.push('txAmount');
    }
    if (data.date) {
      document.getElementById('txDate').value = data.date;
      filledIds.push('txDate');
    }
    if (data.category) {
      ensureSelectOption(document.getElementById('txCategory'), data.category);
      filledIds.push('txCategory');
    }
    if (data.wallet) {
      ensureSelectOption(document.getElementById('txWallet'), data.wallet);
      filledIds.push('txWallet');
    }
    const noteText = data.note || data.merchant || '';
    if (noteText) {
      document.getElementById('txNote').value = noteText;
      filledIds.push('txNote');
    }

    highlightAiFilledFields(filledIds);

    if (data.isReceipt === false) {
      setReceiptScanStatus(
        'warning',
        'Bukan struk pembayaran',
        'Silakan pilih foto struk / bukti transfer yang jelas.'
      );
      showToast('Gambar sepertinya bukan struk pembayaran.');
    } else if (data.amount <= 0) {
      setReceiptScanStatus(
        'warning',
        'Nominal belum terbaca jelas',
        'Periksa foto atau isi nominal secara manual.'
      );
      showToast('Nominal belum terbaca jelas, silakan lengkapi manual.');
    } else {
      const meta =
        [data.merchant, data.itemsSummary].filter(Boolean).join(' • ') ||
        'Silakan periksa data lalu klik Simpan Transaksi.';
      setReceiptScanStatus('success', 'Struk berhasil dibaca AI', meta);
      showToast('Struk berhasil dibaca! Periksa data lalu klik Simpan.');
    }
  } catch (err) {
    if (err?.name === 'AbortError' || receiptScanAbortController !== controller) return;
    console.error('Receipt scan error:', err);
    const message = err?.message || 'Coba foto ulang dengan pencahayaan lebih jelas.';
    setReceiptScanStatus('error', 'Gagal membaca struk', message);
    showToast(message);
  } finally {
    if (receiptScanAbortController === controller) {
      receiptScanAbortController = null;
      setReceiptScanButtonsDisabled(false);
    }
  }
}

function openModal(tx = null, options = {}) {
  const modal = document.getElementById('txModal');
  resetReceiptScannerUI();
  const scanBox = document.getElementById('receiptScanBox');
  if (scanBox) scanBox.hidden = Boolean(tx);

  document.getElementById('modalTitle').textContent = tx ? 'Edit Transaksi' : 'Tambah Transaksi';
  document.getElementById('txId').value = tx ? tx.id : '';
  document.getElementById('txAmount').value = tx ? tx.amount : '';
  document.getElementById('txDate').value = tx ? tx.date : getLocalDateString();
  document.getElementById('txNote').value = tx ? tx.note : '';

  setModalType(tx ? tx.type : 'expense');
  const catSelect = document.getElementById('txCategory');
  const walletSelect = document.getElementById('txWallet');
  if (tx) {
    ensureSelectOption(catSelect, tx.category);
    ensureSelectOption(walletSelect, tx.wallet);
  } else {
    walletSelect.selectedIndex = 0;
  }

  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  syncBodyScrollLock();

  if (!tx && options.focusScan && scanBox) {
    scanBox.classList.add('pulse-focus');
    receiptFocusTimer = setTimeout(() => scanBox.classList.remove('pulse-focus'), 1200);
  }
}

function closeModal() {
  resetReceiptScannerUI();
  const modal = document.getElementById('txModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  syncBodyScrollLock();
}

function setModalType(type) {
  document.getElementById('txType').value = type;
  document.querySelectorAll('.type-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.type === type);
  });

  const catSelect = document.getElementById('txCategory');
  const categories = APP_CONFIG.CATEGORIES[type] || [];
  catSelect.innerHTML = categories
    .map((c) => `<option value="${c.id}">${c.icon} ${escapeHtml(c.name)}</option>`)
    .join('');
}

function populateWalletSelect() {
  const optionsHtml = APP_CONFIG.WALLETS.map(
    (w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`
  ).join('');
  document.getElementById('txWallet').innerHTML = optionsHtml;
  document.getElementById('payWallet').innerHTML = optionsHtml;
}

function populateDebtProviderSelect() {
  const optionsHtml = APP_CONFIG.DEBT_PROVIDERS.map(
    (p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`
  ).join('');
  document.getElementById('debtProvider').innerHTML = optionsHtml;
  document.getElementById('debtProviderFilter').innerHTML =
    '<option value="all">Semua Penyedia</option>' + optionsHtml;
}

/* Hutang & PayLater */
function getDebtStatus(debt) {
  const total = Math.max(0, Number(debt.totalAmount) || 0);
  const paid = Math.min(total, Math.max(0, Number(debt.paidAmount) || 0));
  const remaining = Math.max(0, total - paid);
  const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 100;

  if (remaining <= 0) {
    return { status: 'paid', label: 'Lunas', badgeClass: 'status-paid', remaining: 0, paid, total, pct: 100, daysLeft: null };
  }

  let daysLeft = null;
  if (debt.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(debt.dueDate)) {
    const [y, m, d] = debt.dueDate.split('-').map(Number);
    const dueMs = new Date(y, m - 1, d).getTime();
    const now = new Date();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    daysLeft = Math.round((dueMs - todayMs) / 86400000);
  }

  if (daysLeft !== null && daysLeft < 0) {
    return { status: 'overdue', label: `Terlambat ${Math.abs(daysLeft)} hari`, badgeClass: 'status-overdue', remaining, paid, total, pct, daysLeft };
  }
  if (daysLeft === 0) {
    return { status: 'overdue', label: 'Jatuh Tempo Hari Ini', badgeClass: 'status-overdue', remaining, paid, total, pct, daysLeft };
  }
  if (daysLeft !== null && daysLeft <= 7) {
    return { status: 'soon', label: `Jatuh tempo ${daysLeft} hari lagi`, badgeClass: 'status-soon', remaining, paid, total, pct, daysLeft };
  }
  return { status: 'unpaid', label: 'Belum Lunas', badgeClass: 'status-unpaid', remaining, paid, total, pct, daysLeft };
}

function sortDebtList(list) {
  return [...list].sort((a, b) => {
    const aPaid = getDebtStatus(a).status === 'paid';
    const bPaid = getDebtStatus(b).status === 'paid';
    if (aPaid !== bPaid) return aPaid ? 1 : -1;
    const aDue = a.dueDate || '9999-12-31';
    const bDue = b.dueDate || '9999-12-31';
    const dueCmp = aDue.localeCompare(bDue);
    if (dueCmp !== 0) return dueCmp;
    return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
  });
}

function getFilteredDebts() {
  const keyword = document.getElementById('debtSearchInput').value.trim().toLowerCase();
  const providerVal = document.getElementById('debtProviderFilter').value;
  const statusVal = document.getElementById('debtStatusFilter').value;

  return sortDebtList(AppState.debts).filter((debt) => {
    if (providerVal !== 'all' && debt.provider !== providerVal) return false;
    const info = getDebtStatus(debt);
    if (statusVal === 'paid' && info.status !== 'paid') return false;
    if (statusVal === 'unpaid' && info.status === 'paid') return false;
    if (statusVal === 'overdue' && info.status !== 'overdue') return false;

    if (keyword) {
      const haystack = `${debt.title || ''} ${debt.provider || ''} ${debt.note || ''} ${debt.installmentNote || ''}`.toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
}

function renderDashboardDebtBanner() {
  const banner = document.getElementById('dashboardDebtBanner');
  if (!banner) return;

  const unpaid = sortDebtList(AppState.debts).filter((d) => getDebtStatus(d).status !== 'paid');
  if (unpaid.length === 0) {
    banner.hidden = true;
    return;
  }

  const totalRemaining = unpaid.reduce((sum, d) => sum + getDebtStatus(d).remaining, 0);
  const nearest = unpaid[0];
  const nearestInfo = getDebtStatus(nearest);

  document.getElementById('dashboardDebtBannerTitle').textContent =
    `Total Tanggungan Hutang & PayLater: ${formatRupiah(totalRemaining)}`;
  document.getElementById('dashboardDebtBannerMeta').textContent =
    `${unpaid.length} tagihan aktif • Terdekat: ${nearest.provider} (${formatDateID(nearest.dueDate)} — ${nearestInfo.label})`;
  banner.hidden = false;
}

function renderDebtSection() {
  const container = document.getElementById('debtsListContainer');
  if (!container) return;

  let totalRemaining = 0;
  let totalPaid = 0;
  let unpaidCount = 0;
  let paidCount = 0;
  let overdueCount = 0;

  const sortedAll = sortDebtList(AppState.debts);
  let nearestUnpaid = null;

  sortedAll.forEach((debt) => {
    const info = getDebtStatus(debt);
    totalRemaining += info.remaining;
    totalPaid += info.paid;
    if (info.status === 'paid') {
      paidCount += 1;
    } else {
      unpaidCount += 1;
      if (info.status === 'overdue') overdueCount += 1;
      if (!nearestUnpaid) nearestUnpaid = { debt, info };
    }
  });

  document.getElementById('debtTotalRemaining').textContent = formatRupiah(totalRemaining);
  document.getElementById('debtRemainingMeta').textContent = `${unpaidCount} tagihan aktif`;
  document.getElementById('debtTotalPaid').textContent = formatRupiah(totalPaid);
  document.getElementById('debtPaidMeta').textContent = `Dari ${sortedAll.length} total tagihan`;
  document.getElementById('debtNextDue').textContent = nearestUnpaid ? formatDateID(nearestUnpaid.debt.dueDate) : '-';
  document.getElementById('debtNextDueMeta').textContent = nearestUnpaid
    ? `${nearestUnpaid.debt.provider} • ${nearestUnpaid.info.label}`
    : 'Tidak ada tagihan aktif';
  document.getElementById('debtActiveCount').textContent = String(unpaidCount);
  document.getElementById('debtStatusMeta').textContent = `${paidCount} lunas • ${overdueCount} jatuh tempo/telat`;

  const filtered = getFilteredDebts();
  document.getElementById('debtCountBadge').textContent = `${filtered.length} tanggungan ditampilkan`;

  if (filtered.length === 0) {
    container.innerHTML =
      '<div class="empty-state">Belum ada daftar hutang / PayLater yang cocok. Klik "+ Tambah Hutang / PayLater" untuk mulai mencatat.</div>';
    return;
  }

  container.innerHTML = filtered
    .map((debt) => {
      const info = getDebtStatus(debt);
      const safeId = escapeHtml(debt.id);
      const barClass = info.status === 'paid' ? 'progress-safe' : info.status === 'overdue' ? 'progress-over' : 'progress-warn';
      const cardExtraClass = info.status === 'paid' ? 'is-paid' : info.status === 'overdue' ? 'is-overdue' : '';
      const metaParts = [`Jatuh tempo: ${formatDateID(debt.dueDate)}`];
      if (debt.installmentNote) metaParts.push(`Cicilan: ${escapeHtml(debt.installmentNote)}`);
      if (debt.note) metaParts.push(escapeHtml(debt.note));

      return `
        <article class="debt-card ${cardExtraClass}">
          <div class="debt-card-top">
            <div>
              <div class="debt-badges">
                <span class="provider-badge">${escapeHtml(debt.provider)}</span>
                <span class="status-badge ${info.badgeClass}">${escapeHtml(info.label)}</span>
              </div>
              <div class="debt-title">${escapeHtml(debt.title)}</div>
              <div class="debt-meta">${metaParts.join(' • ')}</div>
            </div>
            <div class="debt-amounts-row">
              <div class="debt-remaining">${info.remaining > 0 ? 'Sisa ' + formatRupiah(info.remaining) : 'Lunas'}</div>
              <div class="debt-meta">Terbayar ${formatRupiah(info.paid)} / ${formatRupiah(info.total)} (${info.pct}%)</div>
            </div>
          </div>

          <div class="progress-track">
            <div class="progress-fill ${barClass}" style="width: ${info.pct}%"></div>
          </div>

          <div class="debt-card-actions">
            ${info.remaining > 0 ? `<button type="button" class="btn btn-primary btn-sm" data-debt-action="pay" data-id="${safeId}">Bayar Cicilan</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-debt-action="edit" data-id="${safeId}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-debt-action="delete" data-id="${safeId}">Hapus</button>
          </div>
        </article>
      `;
    })
    .join('');
}

function openDebtModal(debt = null) {
  const modal = document.getElementById('debtModal');
  document.getElementById('debtModalTitle').textContent = debt ? 'Edit Hutang / PayLater' : 'Tambah Hutang / PayLater';
  document.getElementById('debtId').value = debt ? debt.id : '';
  const providerSelect = document.getElementById('debtProvider');
  if (debt) {
    ensureSelectOption(providerSelect, debt.provider);
  } else {
    providerSelect.value = APP_CONFIG.DEBT_PROVIDERS[0];
  }
  document.getElementById('debtDueDate').value = debt ? debt.dueDate : getLocalDateString();
  document.getElementById('debtTitle').value = debt ? debt.title : '';
  document.getElementById('debtTotalAmount').value = debt ? debt.totalAmount : '';
  document.getElementById('debtPaidAmount').value = debt ? debt.paidAmount : 0;
  document.getElementById('debtInstallmentNote').value = debt?.installmentNote || '';
  document.getElementById('debtNote').value = debt?.note || '';

  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  syncBodyScrollLock();
}

function closeDebtModal() {
  const modal = document.getElementById('debtModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  syncBodyScrollLock();
}

async function persistDebts(nextList) {
  const sorted = sortDebtList(nextList);
  if (AppState.mode === 'cloud' && AppState.user) {
    await FirebaseService.saveDebts(AppState.user.uid, sorted);
  } else {
    StorageService.saveDebts(sorted);
  }
  AppState.debts = sorted;
  renderDashboardDebtBanner();
  renderDebtSection();
}

async function handleDebtSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('debtId').value;
  const existing = id ? AppState.debts.find((d) => d.id === id) : null;
  const totalAmount = Math.max(1, Number(document.getElementById('debtTotalAmount').value) || 0);
  const paidAmount = Math.min(totalAmount, Math.max(0, Number(document.getElementById('debtPaidAmount').value) || 0));

  const payload = {
    id: id || 'debt-' + Date.now(),
    provider: document.getElementById('debtProvider').value,
    dueDate: document.getElementById('debtDueDate').value,
    title: document.getElementById('debtTitle').value.trim(),
    totalAmount,
    paidAmount,
    installmentNote: document.getElementById('debtInstallmentNote').value.trim(),
    note: document.getElementById('debtNote').value.trim(),
    payments: existing?.payments || [],
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };

  if (!payload.title || !payload.dueDate || payload.totalAmount <= 0) return;

  const saveBtn = document.getElementById('saveDebtBtn');
  saveBtn.disabled = true;

  try {
    const nextList = id
      ? AppState.debts.map((d) => (d.id === id ? payload : d))
      : [payload, ...AppState.debts];
    await persistDebts(nextList);
    closeDebtModal();
    showToast(id ? 'Data hutang diperbarui.' : 'Tagihan hutang / PayLater ditambahkan.');
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan tagihan: ' + (err?.message || 'Terjadi kesalahan.'));
  } finally {
    saveBtn.disabled = false;
  }
}

function openDebtPayModal(debtId) {
  const debt = AppState.debts.find((d) => d.id === debtId);
  if (!debt) return;

  const info = getDebtStatus(debt);
  document.getElementById('payDebtId').value = debt.id;
  document.getElementById('payDebtSummary').innerHTML = `
    <strong>${escapeHtml(debt.provider)} — ${escapeHtml(debt.title)}</strong><br />
    Sisa tagihan: <strong>${formatRupiah(info.remaining)}</strong> (dari ${formatRupiah(info.total)})
  `;
  document.getElementById('payAmount').value = info.remaining;
  document.getElementById('payAmount').max = info.remaining;
  document.getElementById('payDate').value = getLocalDateString();
  document.getElementById('payWallet').selectedIndex = 0;
  document.getElementById('payRecordTx').checked = true;

  const modal = document.getElementById('debtPayModal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  syncBodyScrollLock();
}

function closeDebtPayModal() {
  const modal = document.getElementById('debtPayModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  syncBodyScrollLock();
}

async function handleDebtPaySubmit(e) {
  e.preventDefault();
  const debtId = document.getElementById('payDebtId').value;
  const debt = AppState.debts.find((d) => d.id === debtId);
  if (!debt) return;

  const info = getDebtStatus(debt);
  const rawPay = Number(document.getElementById('payAmount').value) || 0;
  const payAmount = Math.min(info.remaining, Math.max(0, rawPay));
  const payDate = document.getElementById('payDate').value;
  const payWallet = document.getElementById('payWallet').value;
  const recordTx = document.getElementById('payRecordTx').checked;

  if (payAmount <= 0 || !payDate) {
    showToast('Masukkan nominal pembayaran yang valid.');
    return;
  }

  const confirmBtn = document.getElementById('confirmDebtPayBtn');
  confirmBtn.disabled = true;

  try {
    const nextPaid = Math.min(info.total, info.paid + payAmount);
    const nextPayments = [...(debt.payments || []), { amount: payAmount, date: payDate, wallet: payWallet }];
    const nextDebts = AppState.debts.map((d) =>
      d.id === debtId ? { ...d, paidAmount: nextPaid, payments: nextPayments, updatedAt: Date.now() } : d
    );
    await persistDebts(nextDebts);

    if (recordTx) {
      const txPayload = {
        type: 'expense',
        amount: payAmount,
        date: payDate,
        category: 'hutang',
        wallet: payWallet,
        note: `Bayar ${debt.provider} - ${debt.title}`,
        createdAt: Date.now(),
      };

      if (AppState.mode === 'cloud' && AppState.user) {
        await FirebaseService.saveTransaction(AppState.user.uid, txPayload);
      } else {
        AppState.transactions.unshift({ ...txPayload, id: 'tx-' + Date.now() });
        StorageService.saveTransactions(AppState.transactions);
        renderAll();
      }
    }

    closeDebtPayModal();
    showToast(
      nextPaid >= info.total
        ? `Tagihan ${debt.provider} telah LUNAS!`
        : `Pembayaran ${formatRupiah(payAmount)} berhasil dicatat.`
    );
  } catch (err) {
    console.error(err);
    showToast('Gagal memproses pembayaran: ' + (err?.message || 'Terjadi kesalahan.'));
  } finally {
    confirmBtn.disabled = false;
  }
}

async function deleteDebt(debtId) {
  const ok = await showConfirmDialog({
    title: 'Hapus Tagihan',
    message: 'Hapus catatan hutang / PayLater ini dari daftar Anda?',
    confirmText: 'Hapus',
    danger: true,
  });
  if (!ok) return;
  try {
    const nextList = AppState.debts.filter((d) => d.id !== debtId);
    await persistDebts(nextList);
    showToast('Catatan hutang dihapus.');
  } catch (err) {
    console.error(err);
    showToast('Gagal menghapus hutang: ' + (err?.message || 'Terjadi kesalahan.'));
  }
}

async function handleExportDebtsExcel() {
  const list = getFilteredDebts();
  if (list.length === 0) {
    showToast('Tidak ada data hutang untuk diekspor.');
    return;
  }
  const btn = document.getElementById('exportDebtsExcelBtn');
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Menyiapkan...';
  try {
    const res = await StorageService.exportDebtsToExcel(list);
    showToast(`${res.count} tagihan hutang diekspor ke Excel (.${res.format}).`);
  } catch (err) {
    console.error(err);
    showToast('Gagal mengekspor daftar hutang.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
}

function populateFilterCategorySelect() {
  const select = document.getElementById('categoryFilter');
  const options = getAllCategories()
    .map((c) => `<option value="${c.id}">${c.icon} ${escapeHtml(c.name)}</option>`)
    .join('');
  select.innerHTML = '<option value="all">Semua Kategori</option>' + options;
}

async function handleTxSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('txId').value;
  const existingTx = id ? AppState.transactions.find((t) => t.id === id) : null;
  const payload = {
    id: id || undefined,
    type: document.getElementById('txType').value,
    amount: Number(document.getElementById('txAmount').value),
    date: document.getElementById('txDate').value,
    category: document.getElementById('txCategory').value,
    wallet: document.getElementById('txWallet').value,
    note: document.getElementById('txNote').value.trim(),
    createdAt: existingTx?.createdAt || Date.now(),
  };

  if (payload.amount <= 0 || !payload.note || !payload.date) return;

  const saveBtn = document.getElementById('saveTxBtn');
  saveBtn.disabled = true;

  try {
    if (AppState.mode === 'cloud' && AppState.user) {
      await FirebaseService.saveTransaction(AppState.user.uid, payload);
      showToast(id ? 'Transaksi diperbarui di Firebase.' : 'Transaksi disimpan ke Firebase.');
    } else {
      const localItem = { ...payload, id: id || 'tx-' + Date.now() };
      if (id) {
        AppState.transactions = AppState.transactions.map((t) => (t.id === id ? localItem : t));
        showToast('Transaksi berhasil diperbarui.');
      } else {
        AppState.transactions.unshift(localItem);
        showToast('Transaksi baru berhasil ditambahkan.');
      }
      StorageService.saveTransactions(AppState.transactions);
      renderAll();
    }

    // Sesuaikan bulan aktif ke bulan transaksi yang baru dimasukkan
    AppState.selectedMonth = payload.date.slice(0, 7);
    document.getElementById('monthFilter').value = AppState.selectedMonth;
    if (AppState.mode === 'cloud') renderAll();
    closeModal();
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan transaksi: ' + (err?.message || 'Terjadi kesalahan.'));
  } finally {
    saveBtn.disabled = false;
  }
}

function editTransaction(id) {
  const tx = AppState.transactions.find((t) => t.id === id);
  if (tx) openModal(tx);
}

async function deleteTransaction(id) {
  const ok = await showConfirmDialog({
    title: 'Hapus Transaksi',
    message: 'Transaksi yang dihapus tidak dapat dikembalikan. Lanjutkan?',
    confirmText: 'Hapus',
    danger: true,
  });
  if (!ok) return;

  try {
    if (AppState.mode === 'cloud' && AppState.user) {
      await FirebaseService.deleteTransaction(AppState.user.uid, id);
    } else {
      AppState.transactions = AppState.transactions.filter((t) => t.id !== id);
      StorageService.saveTransactions(AppState.transactions);
      renderAll();
    }
    showToast('Transaksi dihapus.');
  } catch (err) {
    console.error(err);
    showToast('Gagal menghapus transaksi: ' + (err?.message || 'Terjadi kesalahan.'));
  }
}

function handleImportJson(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data.transactions)) throw new Error('Format tidak valid');
      const nextBudgets = data.budgets && typeof data.budgets === 'object'
        ? { ...APP_CONFIG.DEFAULT_BUDGETS, ...data.budgets }
        : AppState.budgets;
      const hasDebts = Array.isArray(data.debts);

      if (AppState.mode === 'cloud' && AppState.user) {
        await FirebaseService.replaceAllTransactions(AppState.user.uid, data.transactions);
        await FirebaseService.saveBudgets(AppState.user.uid, nextBudgets);
        if (hasDebts) {
          await FirebaseService.saveDebts(AppState.user.uid, data.debts);
        }
      } else {
        AppState.transactions = data.transactions;
        AppState.budgets = nextBudgets;
        if (hasDebts) {
          AppState.debts = sortDebtList(data.debts);
          StorageService.saveDebts(AppState.debts);
        }
        StorageService.saveTransactions(AppState.transactions);
        StorageService.saveBudgets(AppState.budgets);
        renderAll();
      }
      showToast('Data backup berhasil dipulihkan.');
    } catch (err) {
      console.error(err);
      showToast('File JSON tidak valid. Pastikan memilih file backup dari DompetKu.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

async function handleLoadDemo() {
  const ok = await showConfirmDialog({
    title: 'Muat Data Simulasi',
    message: 'Data transaksi dan anggaran saat ini akan diganti dengan data contoh. Lanjutkan?',
    confirmText: 'Muat Contoh',
  });
  if (!ok) return;
  const demoTx = StorageService.createDemoData();
  const demoBudgets = { ...APP_CONFIG.DEFAULT_BUDGETS };

  try {
    if (AppState.mode === 'cloud' && AppState.user) {
      await FirebaseService.replaceAllTransactions(AppState.user.uid, demoTx);
      await FirebaseService.saveBudgets(AppState.user.uid, demoBudgets);
    } else {
      AppState.transactions = demoTx;
      AppState.budgets = demoBudgets;
      StorageService.saveTransactions(demoTx);
      StorageService.saveBudgets(demoBudgets);
      renderAll();
    }
    showToast('Data simulasi berhasil dimuat.');
  } catch (err) {
    console.error(err);
    showToast('Gagal memuat data simulasi: ' + (err?.message || 'Terjadi kesalahan.'));
  }
}

async function handleClearAllData() {
  const ok = await showConfirmDialog({
    title: 'Hapus Semua Transaksi',
    message: 'Semua data transaksi akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.',
    confirmText: 'Hapus Semua',
    danger: true,
  });
  if (!ok) return;

  try {
    if (AppState.mode === 'cloud' && AppState.user) {
      await FirebaseService.clearAllTransactions(AppState.user.uid);
    } else {
      AppState.transactions = [];
      StorageService.saveTransactions([]);
      renderAll();
    }
    showToast('Semua data transaksi telah dihapus.');
  } catch (err) {
    console.error(err);
    showToast('Gagal menghapus semua data: ' + (err?.message || 'Terjadi kesalahan.'));
  }
}

async function handleMigrateLocalData() {
  if (!(AppState.mode === 'cloud' && AppState.user)) return;
  const localTx = StorageService.getTransactions();
  const localBudgets = StorageService.getBudgets();
  const localDebts = StorageService.getDebts();

  const debtSuffix = localDebts.length > 0 ? ` dan ${localDebts.length} daftar hutang` : '';
  const ok = await showConfirmDialog({
    title: 'Unggah Data Lokal',
    message: `Unggah ${localTx.length} transaksi${debtSuffix} lokal ke akun Cloud Firestore Anda?`,
    confirmText: 'Unggah Sekarang',
  });
  if (!ok) return;

  const btn = document.getElementById('migrateLocalBtn');
  btn.disabled = true;

  try {
    await FirebaseService.migrateLocalData(AppState.user.uid, localTx, localBudgets, localDebts);
    showToast('Data lokal berhasil disinkronkan ke Firebase!');
  } catch (err) {
    console.error(err);
    showToast('Gagal mengunggah data lokal: ' + (err?.message || 'Terjadi kesalahan.'));
  } finally {
    btn.disabled = false;
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove('show'), 2800);
}
