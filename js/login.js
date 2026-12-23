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
  btn.textContent = theme === 'dark' ? '☀️ Mode Terang' : '🌙 Mode Gelap';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#111827' : '#ffffff');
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

