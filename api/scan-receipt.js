/**
 * Vercel Serverless Function: Scan Struk Pembayaran dengan Gemini Vision API
 * Endpoint: POST /api/scan-receipt
 * Environment Variables:
 *   - GEMINI_API_KEY (wajib)
 *   - GEMINI_MODEL   (opsional, default fallback: gemini-3.5-flash-lite -> gemini-flash-lite-latest)
 */

const EXPENSE_CATEGORIES = [
  'makanan',
  'transportasi',
  'tagihan',
  'belanja',
  'kesehatan',
  'hiburan',
  'pendidikan',
  'hutang',
  'lainnya_out',
];

const INCOME_CATEGORIES = [
  'gaji',
  'bisnis',
  'investasi',
  'hadiah',
  'lainnya_in',
];

const WALLETS = [
  'Tunai',
  'Rekening BCA',
  'Rekening Mandiri',
  'Rekening BRI',
  'ShopeePay',
  'GoPay',
  'OVO',
  'DANA',
  'QRIS / E-Wallet Lain',
];

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_CONFIDENCE = ['high', 'medium', 'low'];
const MAX_BASE64_LENGTH = 5_500_000;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    isReceipt: { type: 'BOOLEAN' },
    type: { type: 'STRING', enum: ['expense', 'income'] },
    amount: { type: 'INTEGER' },
    date: { type: 'STRING' },
    merchant: { type: 'STRING' },
    note: { type: 'STRING' },
    category: { type: 'STRING', enum: [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES] },
    wallet: { type: 'STRING', enum: WALLETS },
    itemsSummary: { type: 'STRING' },
    confidence: { type: 'STRING', enum: ALLOWED_CONFIDENCE },
  },
  required: [
    'isReceipt',
    'type',
    'amount',
    'date',
    'merchant',
    'note',
    'category',
    'wallet',
    'itemsSummary',
    'confidence',
  ],
};

function buildPrompt(today) {
  const safeToday = isValidDateString(today) ? today : '';
  const todayHint = safeToday
    ? `Tanggal hari ini adalah ${safeToday}. Jika struk hanya menampilkan tanggal dan bulan tanpa tahun, gunakan tahun ${safeToday.slice(0, 4)}.`
    : 'Jika tahun tidak tercantum di struk, kosongkan field date.';

  return [
    'Kamu adalah asisten pencatat keuangan pribadi Indonesia.',
    'Analisis gambar ini (struk belanja/kasir, nota, invoice, screenshot QRIS, e-wallet, atau bukti transfer m-Banking) dan ekstrak informasi transaksi dalam format JSON sesuai schema.',
    todayHint,
    'Aturan ekstraksi:',
    '- isReceipt: true jika gambar adalah struk pembayaran, nota, invoice, atau bukti transfer/QRIS. false jika jelas bukan bukti transaksi.',
    '- type: default "expense". Gunakan "income" HANYA jika jelas merupakan uang masuk (gaji, transfer masuk ke rekening sendiri, pembayaran diterima).',
    '- amount: TOTAL AKHIR yang dibayar dalam Rupiah sebagai bilangan bulat positif (tanpa titik/koma/Rp). Ambil GRAND TOTAL / TOTAL BAYAR / TOTAL PEMBAYARAN / NOMINAL TRANSFER. JANGAN ambil subtotal sebelum diskon/pajak, uang tunai yang diberikan, atau uang kembalian. Jika tidak terbaca, isi 0.',
    '- date: format YYYY-MM-DD jika tanggal transaksi terbaca jelas. Jika tidak terbaca atau tidak valid, isi string kosong "".',
    '- merchant: nama toko, restoran, merchant, atau penerima yang singkat (maksimal 60 karakter).',
    '- note: deskripsi singkat Bahasa Indonesia yang rapi untuk dicatat (contoh: "Indomaret - Belanja harian", "Kopi Kenangan - Es Kopi Susu", maksimal 80 karakter).',
    `- category: pilih SATU ID paling sesuai. Untuk expense: ${EXPENSE_CATEGORIES.join(', ')}. Untuk income: ${INCOME_CATEGORIES.join(', ')}.`,
    `- wallet: pilih SATU metode paling sesuai dari daftar persis ini: ${WALLETS.join(' | ')}. Panduan: BCA/m-BCA/myBCA -> "Rekening BCA"; Mandiri/Livin -> "Rekening Mandiri"; BRI/BRImo -> "Rekening BRI"; QRIS umum/LinkAja/Blu/Jago/SeaBank -> "QRIS / E-Wallet Lain"; Cash/Tunai/tidak jelas -> "Tunai".`,
    '- itemsSummary: ringkasan singkat 1-3 item utama jika terlihat (maksimal 100 karakter), selain itu "".',
    '- confidence: "high", "medium", atau "low".',
  ].join('\n');
}

function isValidDateString(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function truncateText(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function parseJsonSafe(text) {
  if (typeof text !== 'string') return null;
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const isReceipt = typeof obj.isReceipt === 'boolean' ? obj.isReceipt : true;
  const type = obj.type === 'income' ? 'income' : 'expense';
  const validCategories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const fallbackCategory = type === 'income' ? 'lainnya_in' : 'lainnya_out';
  const category = validCategories.includes(obj.category) ? obj.category : fallbackCategory;
  const wallet = WALLETS.includes(obj.wallet) ? obj.wallet : 'Tunai';
  const rawAmount = Number(obj.amount);
  const amount = Number.isFinite(rawAmount) ? Math.max(0, Math.round(rawAmount)) : 0;
  const date = isValidDateString(obj.date) ? obj.date : '';
  const merchant = truncateText(obj.merchant, 60);
  const note = truncateText(obj.note, 120) || merchant;
  const itemsSummary = truncateText(obj.itemsSummary, 120);
  const confidence = ALLOWED_CONFIDENCE.includes(obj.confidence) ? obj.confidence : 'medium';

  return {
    isReceipt,
    type,
    amount,
    date,
    merchant,
    note,
    category,
    wallet,
    itemsSummary,
    confidence,
  };
}

function parseBody(req) {
  if (!req || req.body == null) return null;
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return null;
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Metode tidak diizinkan. Gunakan POST.' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY belum diatur di Environment Variables Vercel.',
    });
  }

  const body = parseBody(req);
  if (!body) {
    return res.status(400).json({ error: 'Body permintaan JSON tidak valid.' });
  }

  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  if (!rawBase64) {
    return res.status(400).json({ error: 'Gambar struk (imageBase64) wajib dikirim.' });
  }

  if (rawBase64.length > MAX_BASE64_LENGTH) {
    return res.status(413).json({
      error: 'Ukuran gambar terlalu besar. Gunakan foto yang lebih kecil.',
    });
  }

  const mimeType = ALLOWED_MIME_TYPES.includes(body.mimeType) ? body.mimeType : 'image/jpeg';
  const today = typeof body.today === 'string' ? body.today.trim() : '';

  const configuredModel = (process.env.GEMINI_MODEL || '').trim();
  const models = configuredModel ? [configuredModel] : ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

  const payload = {
    contents: [
      {
        parts: [
          { text: buildPrompt(today) },
          {
            inlineData: {
              mimeType,
              data: rawBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let lastStatus = 502;
  let lastErrorMessage = 'Gagal menghubungi layanan AI Gemini.';

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const upstreamMsg = errData?.error?.message || `HTTP ${response.status}`;
        lastStatus = response.status;
        lastErrorMessage = upstreamMsg;

        if ((response.status === 404 || response.status === 429 || response.status === 503) && i < models.length - 1) {
          continue;
        }

        if (response.status === 429) {
          return res.status(429).json({
            error: 'Kuota scan AI sedang penuh (rate limit). Coba lagi beberapa saat.',
          });
        }
        if (response.status === 401 || response.status === 403) {
          return res.status(502).json({
            error: 'GEMINI_API_KEY tidak valid atau tidak memiliki izin akses.',
          });
        }
        return res.status(502).json({
          error: `Gagal memproses gambar dengan Gemini (${response.status}).`,
        });
      }

      const json = await response.json();
      const text = json?.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('')
        .trim();

      if (!text) {
        return res.status(502).json({
          error: 'AI tidak mengembalikan hasil pembacaan struk. Coba foto ulang yang lebih jelas.',
        });
      }

      const parsed = parseJsonSafe(text);
      if (!parsed) {
        return res.status(502).json({
          error: 'Format hasil AI tidak dapat dibaca. Coba foto ulang struk.',
        });
      }

      return res.status(200).json({
        ok: true,
        model,
        data: normalizeResult(parsed),
      });
    } catch (err) {
      lastStatus = 502;
      lastErrorMessage = err?.message || 'Koneksi ke Gemini gagal.';
      if (i < models.length - 1) continue;
    }
  }

  return res.status(lastStatus === 429 ? 429 : 502).json({
    error: `Gagal menghubungi layanan AI Gemini: ${lastErrorMessage}`,
  });
};
