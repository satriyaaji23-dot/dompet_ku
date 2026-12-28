/**
 * Client Helper untuk Kompresi & Scan Struk Pembayaran (via /api/scan-receipt)
 */
import { getLocalDateString } from './config.js';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|heic|heif)$/i;
const SCAN_TIMEOUT_MS = 30000;

function isValidImageFile(file) {
  if (!file) return false;
  if (typeof file.type === 'string' && file.type.startsWith('image/')) return true;
  if (!file.type && typeof file.name === 'string' && IMAGE_EXT_REGEX.test(file.name)) return true;
  return false;
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Format gambar tidak didukung oleh browser ini.'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          if (typeof bitmap.close === 'function') bitmap.close();
        },
      };
    } catch {
      // Fallback ke Image element jika browser gagal decode via createImageBitmap
    }
  }
  const img = await loadImageElement(file);
  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cleanup: () => {},
  };
}

export async function compressReceiptImage(file, { maxSize = 1400, quality = 0.82 } = {}) {
  if (!isValidImageFile(file)) {
    throw new Error('File yang dipilih bukan gambar. Pilih foto JPG, PNG, atau WebP.');
  }

  const decoded = await decodeImage(file);
  try {
    const srcW = decoded.width;
    const srcH = decoded.height;
    if (!srcW || !srcH) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar (Canvas).');
    }

    // Beri latar putih agar gambar PNG transparan tetap terbaca jelas oleh AI
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, quality);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

    return {
      dataUrl,
      base64,
      mimeType,
      width: targetW,
      height: targetH,
    };
  } finally {
    decoded.cleanup();
  }
}

export async function scanReceiptImage(file, { signal } = {}) {
  if (!navigator.onLine) {
    throw new Error('Tidak ada koneksi internet. Scan struk AI memerlukan koneksi internet.');
  }

  const compressed = await compressReceiptImage(file);

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort('timeout'), SCAN_TIMEOUT_MS);

  const onExternalAbort = () => timeoutController.abort(signal.reason || 'aborted');
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      const abortErr = new Error('Pemindaian dibatalkan.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch('/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: compressed.base64,
        mimeType: compressed.mimeType,
        today: getLocalDateString(),
      }),
      signal: timeoutController.signal,
    });

    if (response.status === 404) {
      throw new Error(
        'Fitur scan AI membutuhkan server Vercel (/api/scan-receipt). Deploy ke Vercel atau jalankan vercel dev.'
      );
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error || `Gagal memindai struk (HTTP ${response.status}).`);
    }

    if (!payload?.data) {
      throw new Error('Respon server scan struk tidak lengkap.');
    }

    return {
      data: payload.data,
      previewUrl: compressed.dataUrl,
    };
  } catch (err) {
    if (signal?.aborted) {
      const abortErr = new Error('Pemindaian dibatalkan.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (timeoutController.signal.aborted && timeoutController.signal.reason === 'timeout') {
      throw new Error('Waktu pemindaian habis. Pastikan koneksi stabil lalu coba lagi.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
