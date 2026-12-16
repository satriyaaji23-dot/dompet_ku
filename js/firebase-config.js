/**
 * Konfigurasi Firebase Web App
 *
 * Cara mengisi:
 * 1. Buka Firebase Console -> Project Settings -> Your apps -> Web app (</>)
 * 2. Salin objek firebaseConfig dari Firebase Console dan tempel di bawah ini.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDn_yfrJltTtZorez6z651JvQfzWhFcZNM',
  authDomain: 'kontrol-keuangan.firebaseapp.com',
  projectId: 'kontrol-keuangan',
  storageBucket: 'kontrol-keuangan.firebasestorage.app',
  messagingSenderId: '431987739859',
  appId: '1:431987739859:web:39b589855d54bdb7ed9826',
  measurementId: 'G-EXN0ESWKMW',
};

export function isFirebaseConfigured() {
  const required = ['apiKey', 'authDomain', 'projectId', 'appId'];
  return required.every((key) => {
    const val = firebaseConfig[key];
    return typeof val === 'string' && val.trim() !== '' && !val.startsWith('GANTI_DENGAN_');
  });
}

