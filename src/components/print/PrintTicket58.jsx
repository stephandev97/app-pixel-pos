// PrintTicket58.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatFlavorPortions } from '../../utils/flavorPortions';
import { useReactToPrint } from 'react-to-print';

import { Print, TotalPrint } from '../../pages/Orders/OrdersStyles'; // ajustá este path según tu proyecto :contentReference[oaicite:2]{index=2}
import { logoBase64 as logo } from '../../utils/logoBase64';
import { formatPrice } from '../../utils/formatPrice';
import { markOrderPrinted } from '../../utils/orderPrintStatus';
import { getCleanItemNote, getSmoothieFlavor, getFormattedDrinkName, getCleanSizeLabel, getSizeBadgeInfo } from '../Orders/baristaRecipesData';

const getIceCreamContainerLabel = (name) => {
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

/**
 * Props:
 * - order: { direccion, items, total, method, pago, pagoEfectivo, pagoMp, pagoDebito, pagoDetalle, ... }
 * - autoPrint?: boolean (default true)
 * - onAfterPrint?: () => void
 * - onError?: (err) => void
 * - debugPreview?: boolean (default false) -> muestra el ticket en pantalla
 */
export default function PrintTicket58({
  order,
  autoPrint = true,
  printRequest = 0,
  onAfterPrint,
  onError,
  debugPreview = false,
}) {
  const contentRef = useRef(null);
  const [printedOnce, setPrintedOnce] = useState(false);
  const lastManualPrintRequestRef = useRef(0);

  const direccion = order?.direccion || 'Retiro';
  const total = Number(order?.total || 0);

  const methodNorm = String(order?.method ?? '').toLowerCase();

  // Normaliza items como en Orders.js (agrega "Envío" si corresponde) :contentReference[oaicite:3]{index=3}
  const itemsNorm = useMemo(() => {
    const items = Array.isArray(order?.items) ? order.items : [];
    const hasEnvio = items.some((it) => /envio/i.test(String(it?.name || '')));
    const base = items.map((it) => ({
      ...it,
      name: String(it?.name || '').replace(/^\s*envio\s*\d*/i, 'Envío'),
    }));

    const dirNorm = String(direccion || '').trim().toLowerCase();
    const isNonDelivery =
      dirNorm === 'retiro' ||
      dirNorm.includes('local') ||
      dirNorm.includes('salon') ||
      dirNorm.includes('salón') ||
      dirNorm.includes('take away') ||
      dirNorm.includes('comer');

    if (!isNonDelivery && !hasEnvio) {
      base.push({ name: 'Envío', quantity: 1, category: 'Envio' });
    }
    return base;
  }, [order?.items, direccion]);

  // Ticket "pago" como en Orders.js (Mixto / Transferencia / Débito o monto) :contentReference[oaicite:4]{index=4}
  let ef = Number(order?.pagoEfectivo || 0);
  let mp = Number(order?.pagoMp || 0);
  let db = Number(order?.pagoDebito || 0);
  const pagoRaw = order?.pago;

  const ticketPago =
    methodNorm === 'mixto'
      ? 'Mixto'
      : methodNorm === 'transferencia'
        ? 'Transferencia'
        : methodNorm === 'debito'
          ? 'Débito'
          : pagoRaw;

  // Fallback por si vino pagoDetalle tipo "EF $... + MP $..." :contentReference[oaicite:5]{index=5}
  if (
    (pagoRaw === 'Mixto' || ticketPago === 'Mixto') &&
    ef === 0 &&
    mp === 0 &&
    db === 0 &&
    typeof order?.pagoDetalle === 'string'
  ) {
    const toNum = (s) => Number(String(s).replace(/[^\d.-]/g, '')) || 0;
    const mEf = order.pagoDetalle.match(/EF\s*\$?\s*([\d.,]+)/i);
    const mMp = order.pagoDetalle.match(/MP\s*\$?\s*([\d.,]+)/i);
    const mDb = order.pagoDetalle.match(/(?:DÉB|DEB)\s*\$?\s*([\d.,]+)/i);
    if (mEf) ef = toNum(mEf[1]);
    if (mMp) mp = toNum(mMp[1]);
    if (mDb) db = toNum(mDb[1]);
  }

  const toNum = (s) => {
    if (typeof s === 'number') return Number.isFinite(s) ? s : 0;
    const str = String(s || '').trim();
    if (!str) return 0;
    const normalized = str.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
  };
  const pagoParsed = toNum(pagoRaw);
  const totalPagado =
    methodNorm === 'mixto'
      ? ef + mp + db
      : methodNorm === 'transferencia'
        ? total
        : methodNorm === 'debito'
          ? Number(order?.pagoDebito) || total
          : pagoParsed;

  const pageStyle = `
    @page { size: 48mm auto; margin: 0; }
    @media print {
      html, body { margin: 0 !important; padding: 0 !important; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `;

  const [isPrinting, setIsPrinting] = useState(false);

  const completePrint = () => {
    markOrderPrinted(order?.id);
    setIsPrinting(false);
    setPrintedOnce(true);
    onAfterPrint?.();
  };

  const reactToPrintFn = useReactToPrint({
    contentRef,
    pageStyle,
    removeAfterPrint: true, // <- mejor para evitar refs/DOM stale
    onBeforePrint: async () => {
      setIsPrinting(true);

      // 1) Esperar fuentes (si el navegador las soporta)
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      // 2) Esperar imágenes dentro del ticket (logo)
      const root = contentRef.current;
      if (root) {
        const imgs = Array.from(root.querySelectorAll('img'));
        await Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((res) => {
                img.onload = res;
                img.onerror = res;
              })
          )
        );
      }

      // 3) Forzar un frame de layout
      await new Promise((r) => requestAnimationFrame(r));
    },
    onAfterPrint: completePrint,
    onPrintError: (location, error) => {
      setIsPrinting(false);
      onError?.(error || new Error(`No se pudo imprimir el ticket (${location || 'desconocido'}).`));
    },
  });

  // Auto print 1 sola vez cuando monta
  useEffect(() => {
    if (!autoPrint && !printRequest) return;
    if (autoPrint && printedOnce) return;
    if (!order) return;

    if (!autoPrint && lastManualPrintRequestRef.current === printRequest) return;

    // micro-delay para asegurar que el ref está listo
    const t = setTimeout(() => {
      if (!autoPrint) lastManualPrintRequestRef.current = printRequest;
      try {
        const root = contentRef.current;
        if (window.electron?.ipcRenderer && root) {
          const styles = Array.from(document.querySelectorAll('style'))
            .map((style) => style.outerHTML)
            .join('\n');
          const html = `<!DOCTYPE html><html><head>${styles}<style>@page { size: 48mm auto; margin: 0; } html, body { width: 48mm; margin: 0; padding: 0; background: white; } * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }</style></head><body>${root.outerHTML}</body></html>`;
          setIsPrinting(true);
          setPrintedOnce(true);
          window.electron.ipcRenderer
            .invoke('print-ticket', html)
            .then(completePrint)
            .catch((error) => {
              setIsPrinting(false);
              setPrintedOnce(false);
              onError?.(error);
            });
          return;
        }
        reactToPrintFn?.();
      } catch (e) {
        onError?.(e);
      }
    }, 120);

    return () => clearTimeout(t);
  }, [autoPrint, printRequest, printedOnce, order, reactToPrintFn, onError]);

  const Ticket58 = React.forwardRef(function Ticket58Inner(
    { direccion, itemsNorm, total, pago, ef, mp, db, totalPagado, logo },
    ref
  ) {
    return (
      <Print
        ref={ref}
        className="ticket58"
        style={{
          width: '48mm',
          maxWidth: '48mm',
          boxSizing: 'border-box',
          margin: 0,
          padding: 0,
          lineHeight: 1.25,
          fontSize: '3.8mm',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '2mm' }}>
          <div style={{ borderTop: '1px dashed #000', margin: '12px 0' }} />
          <img
            src={logo}
            alt="Logo"
            style={{ width: '30mm', height: 'auto', display: 'block', margin: '0 auto' }}
          />
        </div>

        <div style={{ width: '100%', textAlign: 'center', margin: '1.5mm 0 .8mm' }}>
          <div
            style={{
              fontSize: '4mm',
              lineHeight: 1.2,
              maxWidth: '52mm',
              margin: '0 auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontWeight: 800,
              textTransform: 'uppercase',
            }}
          >
            {direccion === 'Retiro' ? 'TAKE AWAY' : (direccion || 'TAKE AWAY')}
          </div>
        </div>

        <div style={{ borderTop: '1px dashed #000', margin: '12px 0' }} />

        <div style={{ width: '100%', margin: '1.5mm 0' }}>
          <div
            style={{
              display: 'flex',
              fontWeight: 'bold',
              marginBottom: '1mm',
              fontSize: '3.4mm',
            }}
          >
            <span style={{ width: '6mm' }}>#</span>
            <span style={{ flex: 1, textAlign: 'left' }}>Producto</span>
          </div>

          {itemsNorm.map((it, idx) => {
            const cantidad = Number(it?.quantity ?? it?.qty ?? 1);
            const rawNombre = it?.name || it?.title || it?.label || '';
            const nombre = getFormattedDrinkName(it) || rawNombre;
            const ticketNombre = getIceCreamContainerLabel(nombre);
            const itemNameFontSize = ticketNombre.length > 20 ? '2.8mm' : ticketNombre.length > 16 ? '3.1mm' : '3.5mm';
            const sabores = formatFlavorPortions(it?.sabores);
            return (
              <div key={idx} style={{ marginBottom: '1mm' }}>
                <div style={{ display: 'flex', fontSize: '3.5mm', alignItems: 'baseline' }}>
                  <span style={{ width: '6mm' }}>{cantidad}</span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      textAlign: 'left',
                      whiteSpace: 'nowrap',
                      fontSize: itemNameFontSize,
                      letterSpacing: '-0.03em',
                    }}
                  >
                    {ticketNombre}
                  </span>
                </div>
                {/* Sabores de otros productos (helados, etc., excepto smoothies y cookies) */}
                {(() => {
                  const itNL = (nombre || '').toLowerCase();
                  const isSm = itNL.includes('smoothie') || String(it?.category || '').toLowerCase().includes('smoothie');
                  const isCk = itNL.includes('cookie') || itNL.includes('galletita') || String(it?.category || '').toLowerCase().includes('cookie');
                  if (isSm || isCk || !sabores.length) return null;
                  return (
                    <div
                      style={{
                        marginLeft: '6mm',
                        marginTop: '.6mm',
                        fontSize: '3.3mm',
                        fontWeight: 700,
                        textAlign: 'left',
                      }}
                    >
                      {sabores.map((s, i) => (
                        <div key={i}>• {s}</div>
                      ))}
                    </div>
                  );
                })()}

                {/* Detalles (Cafetería, medida, sabor smoothie, extras, notas limpias) */}
                {(() => {
                  const itNL = (nombre || '').toLowerCase();
                  const isSm = itNL.includes('smoothie') || String(it?.category || '').toLowerCase().includes('smoothie');
                  const sz = isSm ? '12oz' : getCleanSizeLabel(it?.size || it?.medida || '');
                  const szInfo = sz ? getSizeBadgeInfo(sz) : null;
                  const exList = [];
                  if (Array.isArray(it?.extras)) {
                    it.extras.forEach((ex) => {
                      if (ex) exList.push(String(ex).replace(/\s*\(\+?\$?\d+\)/g, '').trim());
                    });
                  }
                  if ((it?.canela || it?.withCinnamon) && !exList.some((e) => /canela/i.test(e))) exList.push('Canela');
                  if (it?.leche_almendras && !exList.some((e) => /almendra/i.test(e))) exList.push('Leche Almendras');
                  if (it?.extra_shot && !exList.some((e) => /shot/i.test(e))) exList.push('Extra Shot');
                  if ((it?.sinCafe || it?.withoutCoffee || it?.isSinCafe) && !exList.some((e) => /sin\s*caf/i.test(e))) {
                    exList.push('Sin café');
                  }

                  const cleanPrintNote = getCleanItemNote(it);
                  if (!sz && !exList.length && !it?.vaso && !cleanPrintNote) return null;

                  return (
                    <div
                      style={{
                        marginLeft: '6mm',
                        marginTop: '.6mm',
                        fontSize: '3.1mm',
                        color: '#333',
                        fontWeight: 700,
                        textAlign: 'left',
                      }}
                    >
                      {sz && (
                        <div style={szInfo?.isLarge ? { fontWeight: 'bold', fontSize: '3.4mm', color: '#000' } : {}}>
                          • Medida: {szInfo?.label || sz} {szInfo?.isLarge ? '★ GRANDE ★' : ''}
                        </div>
                      )}
                      {exList.map((ex, i) => (
                        <div key={i}>• Adicional: {ex}</div>
                      ))}
                      {it?.vaso && <div>• Vaso: "{it.vaso}"</div>}
                      {cleanPrintNote && <div>• Nota: "{cleanPrintNote}"</div>}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        <div style={{ borderTop: '1px dashed #000', margin: '12px 0' }} />

        <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
          <a style={{ textAlign: 'left', fontWeight: 'bold' }}>Total</a>
          <a style={{ textAlign: 'right', fontWeight: 'bold' }}>{formatPrice(total)}</a>
        </TotalPrint>

        {pago === 'Mixto' ? (
          <>
            {ef > 0 && (
              <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
                <a style={{ textAlign: 'left', fontWeight: 'bold' }}>Efectivo</a>
                <a style={{ textAlign: 'right' }}>{formatPrice(ef)}</a>
              </TotalPrint>
            )}
            {mp > 0 && (
              <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
                <a style={{ textAlign: 'left', fontWeight: 'bold' }}>MercadoPago</a>
                <a style={{ textAlign: 'right' }}>{formatPrice(mp)}</a>
              </TotalPrint>
            )}
            {db > 0 && (
              <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
                <a style={{ textAlign: 'left', fontWeight: 'bold' }}>Débito</a>
                <a style={{ textAlign: 'right' }}>{formatPrice(db)}</a>
              </TotalPrint>
            )}
            {totalPagado > total && (
              <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
                <a style={{ textAlign: 'left', fontWeight: 'bold' }}>Cambio</a>
                <a style={{ textAlign: 'right' }}>{formatPrice(totalPagado - total)}</a>
              </TotalPrint>
            )}
          </>
        ) : (
          <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
            <a style={{ textAlign: 'left', fontWeight: 'bold' }}>
              {pago === 'Transferencia' ? 'Transferencia' : 'Paga'}
            </a>
            <a style={{ textAlign: 'right' }}>
              {pago === 'Transferencia'
                ? ''
                : pagoParsed === total
                  ? 'JUSTO'
                  : formatPrice(pagoParsed)}
            </a>
          </TotalPrint>
        )}
        {pago !== 'Mixto' && pago !== 'Transferencia' && totalPagado > total && (
          <TotalPrint style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2mm 0' }}>
            <a style={{ textAlign: 'left', fontWeight: 'bold' }}>Cambio</a>
            <a style={{ textAlign: 'right' }}>{formatPrice(totalPagado - total)}</a>
          </TotalPrint>
        )}

        <div style={{ borderTop: '1px dashed #000', margin: '24px 0' }} />
      </Print>
    );
  });

  return (
    <>
      {/* oculto para imprimir */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: '-10000px',
          zIndex: -1,
          background: '#fff',
        }}
      >
        <Ticket58
          ref={contentRef}
          direccion={direccion}
          itemsNorm={itemsNorm}
          total={total}
          pago={ticketPago}
          ef={ef}
          mp={mp}
          db={db}
          totalPagado={totalPagado}
          logo={logo}
        />
      </div>

      {/* preview opcional */}
      {debugPreview && (
        <div style={{ border: '1px solid #ccc', marginTop: 10, padding: 8, background: '#fff' }}>
          <h4>Vista previa ticket (58mm)</h4>
          <Ticket58
            direccion={direccion}
            itemsNorm={itemsNorm}
            total={total}
            pago={ticketPago}
            ef={ef}
            mp={mp}
            db={db}
            totalPagado={totalPagado}
            logo={logo}
          />
        </div>
      )}
    </>
  );
}
