/**
 * Controller Halaman Login & Pendaftaran DompetKu
 */
import { StorageService } from './storage.js';
import { isFirebaseConfigured } from './firebase-config.js';
import { FirebaseService } from './firebase-service.js';
import { initPWA } from './pwa.js';

const LOCAL_MODE_KEY = 'dompetku_local_mode';
let authMode = 'login';

document.addEventListener('DOMContentLoaded', () => {
  initLoginPage();
});

async function initLoginPage() {
  applyTheme(StorageService.getTheme());

  if (window.location.protocol === 'file:') {
    document.getElementById('protocolBanner').hidden = false;
  }

  bindLoginEvents();
  initPWA();

  if (!isFirebaseConfigured()) {
    showLoginScreen();
    showAuthError('Konfigurasi Firebase belum diisi di js/firebase-config.js. Anda masih dapat masuk menggunakan Mode Lokal.');
    document.getElementById('authSubmitBtn').disabled = true;
    document.getElementById('googleLoginBtn').disabled = true;
    return;
  }

  const initRes = await FirebaseService.init();
  if (!initRes.ready) {
    showLoginScreen();
    showAuthError('Gagal memuat layanan Firebase. Periksa koneksi internet Anda atau gunakan Mode Lokal.');
    return;
  }

  try {
    await FirebaseService.checkRedirectResult();
  } catch (err) {
    showLoginScreen();
    showAuthError(FirebaseService.formatAuthError(err));
  }

  FirebaseService.onAuthChange((user) => {
    if (user) {
      sessionStorage.removeItem(LOCAL_MODE_KEY);
      window.location.replace('index.html');
    } else {
      showLoginScreen();
    }
  });
}

function showLoginScreen() {
  document.getElementById('authSplash').hidden = true;
  document.getElementById('authPage').hidden = false;
}

function bindLoginEvents() {
  document.getElementById('themeToggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    StorageService.saveTheme(next);
  });

  document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
  });

  document.getElementById('authForm').addEventListener('submit', handleAuthSubmit);
  document.getElementById('googleLoginBtn').addEventListener('click', handleGoogleLogin);
  document.getElementById('continueLocalBtn').addEventListener('click', () => {
    sessionStorage.setItem(LOCAL_MODE_KEY, '1');
    window.location.href = 'index.html';
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('themeToggle');
  const isDark = theme === 'dark';
  btn.innerHTML = isDark
    ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-14.07 7.07 1.41-1.41m11.32-11.32 1.41-1.41"/></svg><span>Mode Terang</span>'
    : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><span>Mode Gelap</span>';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#0f172a' : '#1d4ed8');
}

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.authMode === mode);
  });

  const isRegister = mode === 'register';
  document.getElementById('authNameGroup').hidden = !isRegister;
  document.getElementById('authName').required = isRegister;
  document.getElementById('authTitle').textContent = isRegister ? 'Buat Akun Baru' : 'Masuk ke Akun Anda';
  document.getElementById('authSubtitle').textContent = isRegister
    ? 'Daftar untuk menyimpan data keuangan Anda di Cloud Firestore'
    : 'Masuk untuk membuka dashboard keuangan & sinkronisasi cloud';
  document.getElementById('authSubmitBtn').textContent = isRegister ? 'Daftar & Masuk' : 'Masuk';
  hideAuthError();
}

function showAuthError(msg) {
  const errorEl = document.getElementById('authError');
  errorEl.textContent = msg;
  errorEl.hidden = false;
}

function hideAuthError() {
  document.getElementById('authError').hidden = true;
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const submitBtn = document.getElementById('authSubmitBtn');
  const googleBtn = document.getElementById('googleLoginBtn');
  const name = document.getElementById('authName').value.trim();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;

  hideAuthError();
  submitBtn.disabled = true;
  googleBtn.disabled = true;

  try {
    if (authMode === 'register') {
      await FirebaseService.registerWithEmail(name, email, password);
      showToast('Akun berhasil dibuat! Mengalihkan...');
    } else {
      await FirebaseService.loginWithEmail(email, password);
      showToast('Berhasil masuk! Mengalihkan...');
    }
    sessionStorage.removeItem(LOCAL_MODE_KEY);
    window.location.replace('index.html');
  } catch (err) {
    showAuthError(FirebaseService.formatAuthError(err));
    submitBtn.disabled = false;
    googleBtn.disabled = false;
  }
}

async function handleGoogleLogin() {
  const submitBtn = document.getElementById('authSubmitBtn');
  const googleBtn = document.getElementById('googleLoginBtn');

  hideAuthError();
  submitBtn.disabled = true;
  googleBtn.disabled = true;

  try {
    await FirebaseService.loginWithGoogle();
    showToast('Berhasil masuk dengan Google! Mengalihkan...');
    sessionStorage.removeItem(LOCAL_MODE_KEY);
    window.location.replace('index.html');
  } catch (err) {
    showAuthError(FirebaseService.formatAuthError(err));
    submitBtn.disabled = false;
    googleBtn.disabled = false;
  }
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove('show'), 2800);
}

