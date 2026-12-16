/**
 * Layanan Integrasi Firebase (Authentication + Cloud Firestore v11 Modular SDK)
 * SDK dimuat secara dinamis (lazy import) hanya ketika firebaseConfig sudah diisi.
 */
import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';
import { APP_CONFIG } from './config.js';

const FIREBASE_CDN_BASE = 'https://www.gstatic.com/firebasejs/11.6.1';
const MAX_BATCH_OPS = 400;

let appModule = null;
let authModule = null;
let firestoreModule = null;

let firebaseApp = null;
let auth = null;
let db = null;

function sortTransactionsDesc(list) {
  return [...list].sort((a, b) => {
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
  });
}

function sanitizeTxPayload(tx, existingCreatedAt = null) {
  const now = Date.now();
  return {
    type: tx.type === 'income' ? 'income' : 'expense',
    amount: Number(tx.amount) || 0,
    date: String(tx.date || ''),
    category: String(tx.category || ''),
    wallet: String(tx.wallet || ''),
    note: String(tx.note || '').trim(),
    createdAt: Number(tx.createdAt) || existingCreatedAt || now,
    updatedAt: now,
  };
}

async function commitBatchedOperations(operations) {
  for (let i = 0; i < operations.length; i += MAX_BATCH_OPS) {
    const chunk = operations.slice(i, i + MAX_BATCH_OPS);
    const batch = firestoreModule.writeBatch(db);
    chunk.forEach((op) => op(batch));
    await batch.commit();
  }
}

export const FirebaseService = {
  async init() {
    if (!isFirebaseConfigured()) {
      return { configured: false, ready: false, error: null };
    }

    if (firebaseApp && auth && db) {
      return { configured: true, ready: true, error: null };
    }

    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
        import(`${FIREBASE_CDN_BASE}/firebase-auth.js`),
        import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`),
      ]);

      appModule = appMod;
      authModule = authMod;
      firestoreModule = fsMod;

      const apps = appModule.getApps();
      firebaseApp = apps.length > 0 ? apps[0] : appModule.initializeApp(firebaseConfig);
      auth = authModule.getAuth(firebaseApp);

      try {
        db = firestoreModule.initializeFirestore(firebaseApp, {
          localCache: firestoreModule.persistentLocalCache({
            tabManager: firestoreModule.persistentMultipleTabManager(),
          }),
        });
      } catch {
        db = firestoreModule.getFirestore(firebaseApp);
      }

      return { configured: true, ready: true, error: null };
    } catch (err) {
      console.error('Gagal menginisialisasi Firebase:', err);
      return { configured: true, ready: false, error: err };
    }
  },

  onAuthChange(callback) {
    if (!authModule || !auth) return () => {};
    return authModule.onAuthStateChanged(auth, callback);
  },

  async loginWithEmail(email, password) {
    return authModule.signInWithEmailAndPassword(auth, email, password);
  },

  async registerWithEmail(name, email, password) {
    const cred = await authModule.createUserWithEmailAndPassword(auth, email, password);
    if (name && cred.user) {
      await authModule.updateProfile(cred.user, { displayName: name.trim() });
    }
    return cred;
  },

  async loginWithGoogle() {
    const provider = new authModule.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return authModule.signInWithPopup(auth, provider);
  },

  async logout() {
    if (!authModule || !auth) return;
    return authModule.signOut(auth);
  },

  subscribeTransactions(uid, onData, onError) {
    const colRef = firestoreModule.collection(db, 'users', uid, 'transactions');
    return firestoreModule.onSnapshot(
      colRef,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        onData(sortTransactionsDesc(list));
      },
      (err) => {
        console.error('Error listener transaksi Firestore:', err);
        if (onError) onError(err);
      }
    );
  },

  subscribeBudgets(uid, onData, onError) {
    const docRef = firestoreModule.doc(db, 'users', uid, 'settings', 'budgets');
    return firestoreModule.onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists() && snap.data()?.limits) {
          onData({ ...APP_CONFIG.DEFAULT_BUDGETS, ...snap.data().limits });
        } else {
          onData({ ...APP_CONFIG.DEFAULT_BUDGETS });
        }
      },
      (err) => {
        console.error('Error listener anggaran Firestore:', err);
        if (onError) onError(err);
      }
    );
  },

  async saveTransaction(uid, payload) {
    const colRef = firestoreModule.collection(db, 'users', uid, 'transactions');
    const data = sanitizeTxPayload(payload);

    if (payload.id) {
      const docRef = firestoreModule.doc(db, 'users', uid, 'transactions', payload.id);
      await firestoreModule.setDoc(docRef, data, { merge: true });
      return payload.id;
    }

    const docRef = await firestoreModule.addDoc(colRef, data);
    return docRef.id;
  },

  async deleteTransaction(uid, txId) {
    const docRef = firestoreModule.doc(db, 'users', uid, 'transactions', txId);
    await firestoreModule.deleteDoc(docRef);
  },

  async saveBudgets(uid, budgets) {
    const docRef = firestoreModule.doc(db, 'users', uid, 'settings', 'budgets');
    await firestoreModule.setDoc(
      docRef,
      { limits: budgets, updatedAt: Date.now() },
      { merge: true }
    );
  },

  async clearAllTransactions(uid) {
    const colRef = firestoreModule.collection(db, 'users', uid, 'transactions');
    const snap = await firestoreModule.getDocs(colRef);
    const ops = snap.docs.map((d) => (batch) => batch.delete(d.ref));
    if (ops.length > 0) {
      await commitBatchedOperations(ops);
    }
  },

  async replaceAllTransactions(uid, list) {
    const colRef = firestoreModule.collection(db, 'users', uid, 'transactions');
    const existingSnap = await firestoreModule.getDocs(colRef);
    const ops = [];

    existingSnap.docs.forEach((d) => {
      ops.push((batch) => batch.delete(d.ref));
    });

    list.forEach((tx, index) => {
      const safeId = tx.id ? String(tx.id).replace(/\//g, '_') : null;
      const docRef = safeId
        ? firestoreModule.doc(colRef, safeId)
        : firestoreModule.doc(colRef);
      const data = sanitizeTxPayload(tx, Date.now() + index);
      ops.push((batch) => batch.set(docRef, data));
    });

    if (ops.length > 0) {
      await commitBatchedOperations(ops);
    }
  },

  async migrateLocalData(uid, transactions = [], budgets = null) {
    const colRef = firestoreModule.collection(db, 'users', uid, 'transactions');
    const ops = [];

    transactions.forEach((tx, index) => {
      const safeId = tx.id ? String(tx.id).replace(/\//g, '_') : null;
      const docRef = safeId
        ? firestoreModule.doc(colRef, safeId)
        : firestoreModule.doc(colRef);
      const data = sanitizeTxPayload(tx, Date.now() + index);
      ops.push((batch) => batch.set(docRef, data, { merge: true }));
    });

    if (budgets && typeof budgets === 'object') {
      const budgetRef = firestoreModule.doc(db, 'users', uid, 'settings', 'budgets');
      ops.push((batch) =>
        batch.set(
          budgetRef,
          { limits: budgets, updatedAt: Date.now() },
          { merge: true }
        )
      );
    }

    if (ops.length > 0) {
      await commitBatchedOperations(ops);
    }
  },

  formatAuthError(err) {
    const code = err?.code || '';
    const map = {
      'auth/invalid-credential': 'Email atau kata sandi salah.',
      'auth/user-not-found': 'Akun dengan email tersebut tidak ditemukan.',
      'auth/wrong-password': 'Kata sandi yang dimasukkan salah.',
      'auth/email-already-in-use': 'Email ini sudah terdaftar. Silakan masuk.',
      'auth/weak-password': 'Kata sandi terlalu lemah (minimal 6 karakter).',
      'auth/invalid-email': 'Format alamat email tidak valid.',
      'auth/popup-closed-by-user': 'Jendela login Google ditutup sebelum selesai.',
      'auth/popup-blocked': 'Popup login diblokir browser. Izinkan popup untuk situs ini.',
      'auth/unauthorized-domain': 'Domain ini belum diizinkan di Firebase Authentication -> Authorized domains.',
      'auth/operation-not-allowed': 'Metode login ini belum diaktifkan di Firebase Console.',
      'auth/configuration-not-found': 'Firebase Authentication belum diaktifkan di Firebase Console. Buka Build -> Authentication -> Get started, lalu aktifkan Email/Password dan Google.',
      'auth/network-request-failed': 'Koneksi internet bermasalah. Periksa jaringan Anda.',
    };
    return map[code] || err?.message || 'Terjadi kesalahan autentikasi.';
  },
};

