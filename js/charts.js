/**
 * Modul Grafik Native Canvas (Bekerja 100% Offline tanpa CDN eksternal)
 */
import { formatRupiah, getCategoryMeta, getLocalYearMonth } from './config.js';

function escapeChartText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const ChartRenderer = {
  drawCashflowBarChart(canvas, transactions, selectedMonth) {
    if (!canvas) return;
    const containerWidth = canvas.parentElement?.clientWidth || 0;
    if (!containerWidth) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const width = containerWidth;
    const isCompact = width < 420;
    const height = isCompact ? 225 : 255;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, height);

    const safeMonth = /^\d{4}-\d{2}$/.test(selectedMonth || '')
      ? selectedMonth
      : getLocalYearMonth();

    // Bangun daftar 6 bulan terakhir berakhir pada selectedMonth
    const [baseY, baseM] = safeMonth.split('-').map(Number);
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(baseY, baseM - 1 - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', { month: 'short' });
      months.push({ key, label, income: 0, expense: 0 });
    }

    transactions.forEach((tx) => {
      const ym = String(tx.date || '').slice(0, 7);
      const target = months.find((m) => m.key === ym);
      if (target) {
        if (tx.type === 'income') target.income += Number(tx.amount) || 0;
        else target.expense += Number(tx.amount) || 0;
      }
    });

    const maxVal = Math.max(
      100000,
      ...months.flatMap((m) => [m.income, m.expense])
    );

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const activeTextColor = isDark ? '#f8fafc' : '#0f172a';

    const padLeft = isCompact ? 46 : 58;
    const padRight = isCompact ? 10 : 16;
    const padTop = 18;
    const padBottom = 32;
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;

    // Garis Grid Horizontal Putus-putus
    ctx.font = `500 ${isCompact ? 10 : 11}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillStyle = textColor;
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const y = padTop + (chartH / steps) * i;
      const val = maxVal - (maxVal / steps) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();

      const shortVal = val >= 1000000000
        ? (val / 1000000000).toFixed(1) + 'M'
        : val >= 1000000
        ? (val / 1000000).toFixed(1) + 'jt'
        : val >= 1000
        ? Math.round(val / 1000) + 'rb'
        : '0';
      ctx.textAlign = 'right';
      ctx.fillText(shortVal, padLeft - 8, y + 4);
    }
    ctx.setLineDash([]);

    // Batang Gradien per Bulan
    const groupW = chartW / months.length;
    const barW = Math.min(isCompact ? 16 : 22, groupW * 0.28);

    const incomeGrad = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
    incomeGrad.addColorStop(0, '#34d399');
    incomeGrad.addColorStop(1, '#059669');

    const expenseGrad = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
    expenseGrad.addColorStop(0, '#fb7185');
    expenseGrad.addColorStop(1, '#e11d48');

    months.forEach((m, idx) => {
      const centerX = padLeft + groupW * idx + groupW / 2;

      const incH = (m.income / maxVal) * chartH;
      const expH = (m.expense / maxVal) * chartH;

      // Bar Pemasukan
      ctx.fillStyle = incomeGrad;
      this._roundRect(ctx, centerX - barW - 2.5, padTop + chartH - incH, barW, incH, 6);

      // Bar Pengeluaran
      ctx.fillStyle = expenseGrad;
      this._roundRect(ctx, centerX + 2.5, padTop + chartH - expH, barW, expH, 6);

      // Label Bulan
      const isCurrent = idx === months.length - 1;
      ctx.fillStyle = isCurrent ? activeTextColor : textColor;
      ctx.font = `${isCurrent ? 700 : 500} ${isCompact ? 10 : 11}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(m.label, centerX, height - 10);
    });
  },

  drawCategoryDonutChart(canvas, legendEl, expenseTransactions) {
    if (!canvas || !legendEl) return;
    const ctx = canvas.getContext('2d');
    const parentW = canvas.parentElement?.clientWidth || 210;
    const size = Math.min(216, Math.max(172, parentW - 24));
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const totals = {};
    let grandTotal = 0;
    expenseTransactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      totals[tx.category] = (totals[tx.category] || 0) + amt;
      grandTotal += amt;
    });

    const entries = Object.entries(totals)
      .map(([catId, amount]) => ({
        meta: getCategoryMeta('expense', catId),
        amount,
      }))
      .sort((a, b) => b.amount - a.amount);

    const cx = size / 2;
    const cy = size / 2;
    const outerR = Math.round(size * (92 / 216));
    const innerR = Math.round(size * (60 / 216));
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    if (grandTotal === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
      ctx.fill();

      ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Belum ada', cx, cy - 2);
      ctx.fillText('pengeluaran', cx, cy + 15);

      legendEl.innerHTML = '<li class="empty-state">Tidak ada data pengeluaran bulan ini.</li>';
      return;
    }

    let startAngle = -Math.PI / 2;
    entries.forEach((item) => {
      const sliceAngle = (item.amount / grandTotal) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, startAngle + sliceAngle);
      ctx.arc(cx, cy, innerR, startAngle + sliceAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = item.meta.color;
      ctx.fill();
      if (entries.length > 1) {
        ctx.strokeStyle = isDark ? '#111827' : '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      startAngle += sliceAngle;
    });

    // Teks Total di Tengah Donut
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Total Keluar', cx, cy - 6);

    ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
    ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
    const shortTotal =
      grandTotal >= 1000000
        ? 'Rp ' + (grandTotal / 1000000).toFixed(1) + ' jt'
        : formatRupiah(grandTotal);
    ctx.fillText(shortTotal, cx, cy + 13);

    // Legenda
    legendEl.innerHTML = entries
      .slice(0, 6)
      .map((item) => {
        const pct = Math.round((item.amount / grandTotal) * 100);
        return `
          <li>
            <span class="legend-name">
              <i class="dot" style="background:${escapeChartText(item.meta.color)}"></i>
              ${escapeChartText(item.meta.name)}
            </span>
            <strong class="legend-pct">${pct}%</strong>
          </li>
        `;
      })
      .join('');
  },

  _roundRect(ctx, x, y, w, h, r) {
    if (h <= 0) return;
    const radius = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    ctx.fill();
  },
};
