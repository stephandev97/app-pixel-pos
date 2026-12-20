import { formatPrice } from './formatPrice';

export function ticket58Html(ticketData, opts = {}) {
  const direccion = ticketData?.direccion || 'Retiro';
  const items = Array.isArray(ticketData?.items) ? ticketData.items : [];
  const total = Number(ticketData?.total || 0);

  const pago = ticketData?.pago;
  const ef = Number(ticketData?.pagoEfectivo || 0);
  const mp = Number(ticketData?.pagoMp || 0);
  const db = Number(ticketData?.pagoDebito || 0);

  const toNum = (s) => {
    if (typeof s === 'number') return Number.isFinite(s) ? s : 0;
    const str = String(s || '').trim();
    if (!str) return 0;
    const normalized = str
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/[^\d.-]/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
  };
  const isMixto = pago === 'Mixto';
  const isTransfer = pago === 'Transferencia';
  const isDebito = pago === 'Debito' || pago === 'Débito';
  const isCash = Number.isFinite(toNum(pago));

  const totalPagado = isMixto
    ? ef + mp + db
    : isTransfer
      ? total
      : isDebito
        ? db || total
        : toNum(pago || 0);
  const cambio = Math.max(totalPagado - total, 0);

  const esc = (s) =>
    String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');

  const withIceCreamContainerLabel = (name) => {
    const rawName = String(name || '').trim();
    const normalized = rawName.toLowerCase().replace(/\s+/g, ' ');
    if (!rawName || /\((?:cuarto|medio|kilo)\)/i.test(rawName)) return rawName;
    if (/\b1\s*\/\s*4(?:\s*kg)?\b/.test(normalized) || normalized.includes('cuarto')) {
      return `${rawName} (cuarto)`;
    }
    if (/\b1\s*\/\s*2(?:\s*kg)?\b/.test(normalized) || normalized.includes('medio')) {
      return `${rawName} (medio)`;
    }
    if (/\b1\s*(?:kg|kilo)\b/.test(normalized)) return `${rawName} (kilo)`;
    return rawName;
  };

  // logoDataUrl: "data:image/png;base64,...."
  const logoDataUrl = opts?.logoDataUrl ? String(opts.logoDataUrl) : '';

  const itemsHtml = items
    .map((it) => {
      const cantidad = Number(it?.quantity ?? it?.qty ?? 1);
      const nombre = withIceCreamContainerLabel(it?.name || it?.title || it?.label || '');
      const itemNameFontSize = nombre.length > 20 ? '2.8mm' : nombre.length > 16 ? '3.1mm' : '3.4mm';
      const sabores = Array.isArray(it?.sabores) ? it.sabores.filter(Boolean) : [];

      return `
        <div style="margin-bottom:1mm">
          <div style="display:flex; font-size:3.4mm; align-items:baseline">
            <span style="width:6mm">${cantidad}</span>
            <span style="flex:1; min-width:0; text-align:left; white-space:nowrap; font-size:${itemNameFontSize}; letter-spacing:-0.03em">${esc(nombre)}</span>
          </div>
          ${
            sabores.length
              ? `<div style="margin-left:6mm; margin-top:.6mm; font-size:3mm; font-weight:700; text-align:left">
                   ${sabores.map((s) => `<div>• ${esc(s)}</div>`).join('')}
                 </div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  const pagosHtml = isMixto
    ? `
      ${ef > 0 ? `<div class="totrow"><div class="l">Efectivo</div><div class="r">${esc(formatPrice(ef))}</div></div>` : ''}
      ${mp > 0 ? `<div class="totrow"><div class="l">MercadoPago</div><div class="r">${esc(formatPrice(mp))}</div></div>` : ''}
      ${db > 0 ? `<div class="totrow"><div class="l">Débito</div><div class="r">${esc(formatPrice(db))}</div></div>` : ''}
      ${cambio > 0 ? `<div class="totrow"><div class="l">Cambio</div><div class="r">${esc(formatPrice(cambio))}</div></div>` : ''}
    `
    : isTransfer
      ? `<div class="totrow"><div class="l">Transferencia</div><div class="r"></div></div>`
      : isDebito
        ? `<div class="totrow"><div class="l">Débito</div><div class="r">${esc(formatPrice(db || total))}</div></div>`
        : isCash
          ? `
            <div class="totrow">
              <div class="l">Paga</div>
              <div class="r">${toNum(pago) === total ? 'JUSTO' : esc(formatPrice(toNum(pago)))}</div>
            </div>
            ${cambio > 0 ? `<div class="totrow"><div class="l">Cambio</div><div class="r">${esc(formatPrice(cambio))}</div></div>` : ''}
          `
          : `<div class="totrow"><div class="l">Pago</div><div class="r">${esc(pago)}</div></div>`;

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Ticket 58</title>
  <style>
    /* igual que el pageStyle de Orders/PrintTicket58 */
    @page { size: 58mm auto; margin: 0; }
    @media print {
      html, body { margin: 0 !important; padding: 0 !important; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
    html, body { margin:0; padding:0; background:#fff; }

    /* La impresora del POS está configurada para 48 mm útiles. */
    .ticket {
      width: 48mm;
      max-width: 48mm;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      line-height: 1.25;
      font-size: 3.5mm;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "JetBrains Mono", monospace;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
    }

    .hr { border-top: 1px dashed #000; margin: 12px 0; }

    .hdr {
      display:flex;
      font-weight:bold;
      margin-bottom:1mm;
      font-size:3.4mm;
    }

    .totrow{
      display:flex;
      justify-content:space-between;
      padding: 2mm 0;
      font-size: 3.4mm;
    }
    .l{ text-align:left; font-weight:bold; }
    .r{ text-align:right; font-weight:bold; }
  </style>
</head>
<body>
  <div class="ticket">
    <div style="text-align:center; margin-bottom:2mm">
      <div class="hr"></div>
      ${logoDataUrl ? `<img src="${logoDataUrl}" alt="Logo" style="width:30mm; height:auto; display:block; margin:0 auto" />` : ''}
    </div>

    <div style="width:100%; text-align:center; margin:1.5mm 0 .8mm">
      <div style="font-size:3.5mm; line-height:1.2; max-width:52mm; margin:0 auto; white-space:pre-wrap; word-break:break-word; font-weight:800; text-transform:uppercase;">
        ${esc(direccion === 'Retiro' ? 'TAKE AWAY' : (direccion || 'TAKE AWAY'))}
      </div>
    </div>

    <div class="hr"></div>

    <div style="width:100%; margin:1.5mm 0">
      <div class="hdr">
        <span style="width:6mm">#</span>
        <span style="flex:1; text-align:left">Producto</span>
      </div>
      ${itemsHtml}
    </div>

    <div class="hr"></div>

    <div class="totrow"><div class="l">Total</div><div class="r">${esc(formatPrice(total))}</div></div>
    ${pagosHtml}

    <div class="hr" style="margin:24px 0"></div>
  </div>
</body>
</html>`;
}
