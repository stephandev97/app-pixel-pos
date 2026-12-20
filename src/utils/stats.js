import { pb } from '../lib/pb';
import { getSmoothieFlavor } from '../components/Orders/baristaRecipesData';

// YYYY-MM-DD local
export function getLocalDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Rango UTC del día (para filtrar si `day` es datetime)
function getUtcDayRange(dateKey) {
  const start = new Date(`${dateKey}T00:00:00Z`).toISOString();
  const end = new Date(`${dateKey}T23:59:59Z`).toISOString();
  return { start, end };
}

// Lee registro del día: prueba TEXT exacto y, si no, rango DATETIME
export async function getDailyStatRecord({ dateKey }) {
  try {
    return await pb.collection('daily_stats').getFirstListItem(`day="${dateKey}"`);
  } catch (e1) {
    if (e1?.status !== 400 && e1?.status !== 404) throw e1;
    const { start, end } = getUtcDayRange(dateKey);
    try {
      return await pb
        .collection('daily_stats')
        .getFirstListItem(`day >= "${start}" && day <= "${end}"`);
    } catch (e2) {
      if (e2?.status === 404 || e2?.status === 400) return null;
      throw e2;
    }
  }
}

// --- helpers JSON ---

// --- helpers ---
function mergeItemsCount(prevMap = {}, items = []) {
  const out = { ...(prevMap || {}) };
  for (const it of items) {
    const key = it?.productId ?? it?.name;
    if (!key) continue;
    const add = Number(it?.qty ?? 1) || 1;
    out[key] = (Number(out[key]) || 0) + add;
  }
  return out;
}

// Normaliza por las dudas si PB devolviera null en el json
function toJsonMap(val) {
  if (val && typeof val === 'object' && !Array.isArray(val)) return { ...val };
  return {};
}

// Crea doc del día (prueba TEXT y luego DATETIME)
async function createDailyStatsDoc({ dateKey, revenue, itemsMap, ordersCount }) {
  // intento TEXT
  try {
    return await pb.collection('daily_stats').create({
      day: dateKey,
      revenue: Number(revenue || 0),
      itemsCount: itemsMap ?? {}, // JSON
      ordersCount: Number(ordersCount || 0),
    });
  } catch (e1) {
    const isDayValidation = e1?.status === 400 && e1?.data && e1.data.day;
    if (!isDayValidation) throw e1;

    // reintento DATETIME (inicio del día)
    const startOfDayIso = new Date(`${dateKey}T00:00:00Z`).toISOString();
    return await pb.collection('daily_stats').create({
      day: startOfDayIso,
      revenue: Number(revenue || 0),
      itemsCount: itemsMap ?? {}, // JSON
      ordersCount: Number(ordersCount || 0),
    });
  }
}

/**
 * Upsert que suma:
 *  - ordersCount: +addOrders (default 1)
 *  - revenue: +addRevenue
 *  - itemsCount: merge JSON con items de la orden
 *
 * @param {object} p
 * @param {string} p.dateKey YYYY-MM-DD
 * @param {number} p.addRevenue
 * @param {Array}  p.items array de items de la orden [{productId|name, qty}, ...]
 * @param {number} p.addOrders default 1
 */
export async function upsertDailyStatsJson({ dateKey, addRevenue, items = [], addOrders = 1 }) {
  const existing = await getDailyStatRecord({ dateKey });

  const deltaMap = mergeItemsCount({}, items);

  if (existing) {
    const prevRevenue = Number(existing.revenue || 0);
    const prevOrders = Number(existing.ordersCount || 0);
    const prevMap = toJsonMap(existing.itemsCount);

    const mergedMap = mergeItemsCount(prevMap, items);

    return await pb.collection('daily_stats').update(existing.id, {
      revenue: prevRevenue + Number(addRevenue || 0),
      ordersCount: prevOrders + Number(addOrders || 1),
      itemsCount: mergedMap, // JSON
    });
  }

  // No existe: crear nuevo
  try {
    return await createDailyStatsDoc({
      dateKey,
      revenue: Number(addRevenue || 0),
      itemsMap: deltaMap, // JSON
      ordersCount: Number(addOrders || 1),
    });
  } catch (e) {
    // Si otro lo creó (unique), releer y actualizar
    const again = await getDailyStatRecord({ dateKey });
    if (!again) throw e;

    const prevRevenue = Number(again.revenue || 0);
    const prevOrders = Number(again.ordersCount || 0);
    const prevMap = toJsonMap(again.itemsCount);
    const mergedMap = mergeItemsCount(prevMap, items);

    return await pb.collection('daily_stats').update(again.id, {
      revenue: prevRevenue + Number(addRevenue || 0),
      ordersCount: prevOrders + Number(addOrders || 1),
      itemsCount: mergedMap,
    });
  }
}

// ✅ DEFINICIÓN FALTANTE
export async function getDailyStatRecordSmart({ dateKey }) {
  try {
    return await pb.collection('daily_stats').getFirstListItem(`day="${dateKey}"`);
  } catch (e) {
    if (e?.status === 404) return null;
    throw e;
  }
}

export async function createDailyStatsDocSmart({
  date = new Date(),
  revenue,
  itemsCount,
  ordersCount,
  extra = {},
}) {
  const coll = pb.collection('daily_stats');

  // YYYY-MM-DD siempre
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const dayKey = `${yyyy}-${mm}-${dd}`;

  return await coll.create({
    day: dayKey, // 👈 siempre YYYY-MM-DD
    revenue: Number(revenue || 0),
    itemsCount: itemsCount ?? {},
    ordersCount: Number(ordersCount || 0),
    ...extra,
  });
}

export function formatLocalYMD(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Devuelve la "fecha de negocio" (Date) desplazada por el corte.
 * Ej: cutoffHour=3 => el tramo 00:00–02:59 cuenta para el día anterior.
 */
export function getBusinessDate(date = new Date(), cutoffHour = 3) {
  const ms = date.getTime() - cutoffHour * 60 * 60 * 1000;
  return new Date(ms); // sigue en hora local del sistema
}

/** Si solo querés la clave YYYY-MM-DD del día de negocio */
export function getBusinessDayKey(date = new Date(), cutoffHour = 3) {
  const d = new Date(date);
  if (d.getHours() < cutoffHour) d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`; // "YYYY-MM-DD"
}

export async function rebuildDailyStatsFromOrders(day) {
  const orders = await pb.collection('orders').getFullList({
    filter: `businessDate = "${day}" && status = "active"`, // usá un "status" en vez de borrar duro, si podés
    perPage: 200,
    fields: 'total,payments,items',
  });

  let revenue = 0,
    ordersCount = 0;
  const itemsCount = {},
    revenueByMethod = {};

  for (const o of orders) {
    ordersCount += 1;
    revenue += Number(o.total || 0);

    for (const p of o.payments || []) {
      const k = p.method;
      revenueByMethod[k] = (revenueByMethod[k] || 0) + Number(p.revenueAmount || 0);
    }

    for (const it of o.items || []) {
      const key = it.sku || it.id || it.name;
      const qty = Number(it.qty ?? it.quantity ?? 1);
      itemsCount[key] = (itemsCount[key] || 0) + qty;
    }
  }

  const coll = pb.collection('daily_stats');
  let doc;
  try {
    doc = await coll.getFirstListItem(`day = "${day}"`);
  } catch {
    doc = await coll.create({
      day,
      revenue: 0,
      ordersCount: 0,
      itemsCount: {},
      revenueByMethod: {},
    });
  }

  await coll.update(doc.id, { revenue, ordersCount, itemsCount, revenueByMethod });
}

export const computeBusinessDate = (d = new Date(), cutoffHour = 3) => {
  const dt = new Date(d);
  if (dt.getHours() < cutoffHour) dt.setDate(dt.getDate() - 1);
  dt.setHours(0, 0, 0, 0);
  return dt.toISOString().slice(0, 10);
};

export function itemsCountFrom(items = []) {
  const acc = {};

  const cleanLabel = (str = '') =>
    String(str || '')
      .replace(/^\d+\s*x\s*/i, '')
      .trim();

  for (const it of items) {
    if (!it) continue;
    const baseName = cleanLabel(it.name || 'Producto');
    const isKgProduct = baseName.toLowerCase().includes('kg');
    const qty = Number(it.quantity || it.qty || 1) || 1;

    // 1. Helados por peso (1kg, 1/2kg, 1/4kg): agrupar siempre por nombre base
    if (isKgProduct) {
      acc[baseName] = (acc[baseName] || 0) + qty;
      continue;
    }

    // Medida de vaso (ej: 8oz, 12oz, 16oz). Smoothie siempre 12oz de momento
    const isSm =
      baseName.toLowerCase().includes('smoothie') ||
      String(it.category || '').toLowerCase().includes('smoothie');
    const size = isSm ? '12oz' : (it.size || it.medida || '').trim();

    // Extras
    const extrasList = [];
    if (Array.isArray(it.extras)) {
      it.extras.forEach((ex) => {
        if (ex) {
          const cleanEx = String(ex).replace(/\s*\(\+?\$?\d+\)/g, '').trim();
          if (cleanEx && !extrasList.includes(cleanEx)) extrasList.push(cleanEx);
        }
      });
    }
    if ((it.canela || it.withCinnamon) && !extrasList.some((e) => /canela/i.test(e))) {
      extrasList.push('Canela');
    }
    if (it.leche_almendras && !extrasList.some((e) => /almendra/i.test(e))) {
      extrasList.push('Leche Almendras');
    }
    if (it.extra_shot && !extrasList.some((e) => /shot/i.test(e))) {
      extrasList.push('Extra Shot');
    }

    const sizeSuffix = size ? ` (${size})` : '';
    const extrasSuffix = extrasList.length > 0 ? ` [+ ${extrasList.join(', ')}]` : '';

    // Sabor de smoothie si aplica
    const smFlavor = isSm ? getSmoothieFlavor(it) : '';

    // 2. Si tiene desglose individual de sabores/variedades con cantidades (saboresBreakdown)
    const breakdown = it.saboresBreakdown;
    if (breakdown && typeof breakdown === 'object' && Object.keys(breakdown).length > 0) {
      for (const [flavor, flavorCount] of Object.entries(breakdown)) {
        const count = Number(flavorCount) || 0;
        if (count <= 0) continue;
        const cleanFlavor = cleanLabel(flavor);
        const key = cleanFlavor
          ? `${baseName} - ${cleanFlavor}${sizeSuffix}${extrasSuffix}`
          : `${baseName}${sizeSuffix}${extrasSuffix}`;
        acc[key] = (acc[key] || 0) + count;
      }
      continue;
    }

    // 3. Si es smoothie con sabor detectado
    if (smFlavor && !baseName.toLowerCase().includes(smFlavor.toLowerCase())) {
      const key = `${baseName} - ${cleanLabel(smFlavor)}${sizeSuffix}${extrasSuffix}`;
      acc[key] = (acc[key] || 0) + qty;
      continue;
    }

    // 4. Si tiene array de sabores pero no breakdown
    if (Array.isArray(it.sabores) && it.sabores.length > 0) {
      const cleanSabores = it.sabores
        .map((s) => cleanLabel(typeof s === 'string' ? s : s?.label || s?.value))
        .filter(Boolean);

      if (cleanSabores.length === 1) {
        const key = `${baseName} - ${cleanSabores[0]}${sizeSuffix}${extrasSuffix}`;
        acc[key] = (acc[key] || 0) + qty;
      } else if (cleanSabores.length > 1) {
        const key = `${baseName} - ${cleanSabores.join(' + ')}${sizeSuffix}${extrasSuffix}`;
        acc[key] = (acc[key] || 0) + qty;
      } else {
        const key = `${baseName}${sizeSuffix}${extrasSuffix}`;
        acc[key] = (acc[key] || 0) + qty;
      }
      continue;
    }

    // 5. Fallback para SKU
    if (typeof it.sku === 'string' && it.sku.includes('__')) {
      const [slug] = it.sku.split('__');
      const nice = slug
        .split('-')
        .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
        .join(' ');
      const key = `${baseName} - ${cleanLabel(nice)}${sizeSuffix}${extrasSuffix}`;
      acc[key] = (acc[key] || 0) + qty;
      continue;
    }

    // 6. Producto simple sin sabores (puede tener size y/o extras)
    const key = `${baseName}${sizeSuffix}${extrasSuffix}`;
    acc[key] = (acc[key] || 0) + qty;
  }

  return acc;
}

export function getLeastSoldFlavors(itemsCount = {}, limit = 5) {
  const flavors = {};

  // Extraer sabores de los productos con sabores
  for (const [productKey, qty] of Object.entries(itemsCount)) {
    if (productKey.includes(' - ')) {
      const rawFlavor = productKey.split(' - ')[1];
      const flavor = rawFlavor
        ? rawFlavor
            .replace(/\s*\([^)]*\)/g, '')
            .replace(/\s*\[[^\]]*\]/g, '')
            .replace(/^\d+\s*x\s*/i, '')
            .trim()
        : '';
      if (flavor) {
        flavors[flavor] = (flavors[flavor] || 0) + qty;
      }
    }
  }

  // Ordenar de menor a mayor y devolver los menos vendidos
  return Object.entries(flavors)
    .sort(([, a], [, b]) => a - b)
    .slice(0, limit)
    .map(([flavor, qty]) => ({ flavor, quantity: qty }));
}

const FIELD_DELIVERY_BY_ADDRESS = 'deliveryByAddress';

export async function upsertDailyStatsJsonSmart({
  day,
  addRevenue = 0,
  addOrders = 0,
  addItems = {},
  paidAmount = {},
  method,
  mode,
  address,
  sign = +1,
  pruneZero = true, // <- borra claves cuyo valor quede 0
  deleteIfEmpty = false, // <- borra el doc del día si queda todo vacío
  epsilon = 0.00001, // <- tolerancia por redondeos
}) {
  const coll = pb.collection('daily_stats');
  const dayStr = typeof day === 'string' ? day : toDayString(day);

  // 1) Traer doc (o no) y abortar restas si no existe
  let doc = null;
  try {
    doc = await coll.getFirstListItem(`day="${dayStr}"`);
  } catch (e) {
    if (e?.status !== 404) throw e;
  }
  if (!doc && sign < 0) return null;

  // 2) Previos con defaults
  const prev = {
    revenue: safeNumber(doc?.revenue),
    ordersCount: safeNumber(doc?.ordersCount),
    itemsCount: safeJson(doc?.itemsCount),
    paidByMethod: safeJson(doc?.paidByMethod),
    revenueByMethod: safeJson(doc?.revenueByMethod),
    ordersByMethod: safeJson(doc?.ordersByMethod),
    ordersByMode: safeJson(doc?.ordersByMode),
    deliveryByAddress: safeJson(doc?.[FIELD_DELIVERY_BY_ADDRESS]),
  };

  const m = normalizeMethod(method);
  const paidMap = safeJson(paidAmount);
  const paidKeys = Object.keys(paidMap);
  const addrKey = mode === 'delivery' && address ? normalizeAddress(address) : null;

  const revTotal = safeNumber(addRevenue);

  // 📊 Cómo repartir el revenue por método (solo lo del pedido)
  let revenueSplit = {};
  if (paidKeys.length && revTotal > 0) {
    // Repartimos según cuánto puso cada método (para Mixto)
    const paidTotal = paidKeys.reduce((sum, k) => sum + safeNumber(paidMap[k]), 0) || 1;

    for (const k of paidKeys) {
      const portion = safeNumber(paidMap[k]) / paidTotal;
      revenueSplit[k] = (revenueSplit[k] || 0) + revTotal * portion;
    }
  } else if (m && revTotal > 0) {
    // Un solo método: todo el revenue va ahí
    revenueSplit[m] = revTotal;
  }

  // 3) Calcular siguiente estado
  let next = {
    revenue: clamp0(prev.revenue + sign * revTotal),
    ordersCount: clamp0(prev.ordersCount + sign * safeNumber(addOrders)),
    itemsCount: mergeCounts(prev.itemsCount, addItems, sign),

    // 💵 Lo que realmente entra a caja por método
    paidByMethod: mergeCounts(prev.paidByMethod, paidAmount, sign),

    // 📈 Revenue por método = SOLO lo del pedido (sin cambio)
    revenueByMethod: mergeCounts(prev.revenueByMethod, revenueSplit, sign),

    ordersByMethod: mergeCounts(
      prev.ordersByMethod,
      paidKeys.length
        ? Object.fromEntries(paidKeys.map((k) => [k, Math.abs(addOrders || 1)]))
        : m
          ? { [m]: Math.abs(addOrders || 1) }
          : {},
      sign
    ),
    ordersByMode: mergeCounts(
      prev.ordersByMode,
      mode ? { [mode]: Math.abs(addOrders || 1) } : {},
      sign
    ),
    deliveryByAddress: (() => {
      if (!addrKey) return { ...prev.deliveryByAddress };
      return mergeCounts(prev.deliveryByAddress, { [addrKey]: Math.abs(addOrders || 1) }, sign);
    })(),
  };

  // 4) Clamp a >= 0 y PRUNE de claves en 0
  next.itemsCount = clampCounts(next.itemsCount, epsilon);
  next.paidByMethod = clampCounts(next.paidByMethod, epsilon);
  next.revenueByMethod = clampCounts(next.revenueByMethod, epsilon);
  next.ordersByMethod = clampCounts(next.ordersByMethod, epsilon);
  next.ordersByMode = clampCounts(next.ordersByMode, epsilon);
  next.deliveryByAddress = clampCounts(next.deliveryByAddress, epsilon);

  if (pruneZero) {
    next.itemsCount = pruneZeroKeys(next.itemsCount, epsilon);
    next.paidByMethod = pruneZeroKeys(next.paidByMethod, epsilon);
    next.revenueByMethod = pruneZeroKeys(next.revenueByMethod, epsilon);
    next.ordersByMethod = pruneZeroKeys(next.ordersByMethod, epsilon);
    next.ordersByMode = pruneZeroKeys(next.ordersByMode, epsilon);
    next.deliveryByAddress = pruneZeroKeys(next.deliveryByAddress, epsilon);
  }

  // 5) (Opcional) si quedó todo vacío, borrar el doc
  if (deleteIfEmpty && isDailyEmpty(next)) {
    if (doc) await coll.delete(doc.id);
    return null;
  }

  // 6) Persistir
  const payload = {
    day: dayStr,
    revenue: next.revenue,
    ordersCount: next.ordersCount,
    itemsCount: next.itemsCount,
    paidByMethod: next.paidByMethod,
    revenueByMethod: next.revenueByMethod,
    ordersByMethod: next.ordersByMethod,
    ordersByMode: next.ordersByMode,
  };
  payload[FIELD_DELIVERY_BY_ADDRESS] = next.deliveryByAddress;

  if (!doc) return await coll.create(payload);
  return await coll.update(doc.id, payload);
}

/* ====== helpers ====== */
function toDayString(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function safeNumber(n, def = 0) {
  const v = Number(n);
  return Number.isFinite(v) ? v : def;
}
function safeJson(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
}
function mergeCounts(base = {}, delta = {}, sign = +1) {
  const out = { ...safeJson(base) };
  for (const k of Object.keys(delta || {})) {
    out[k] = safeNumber(out[k]) + sign * safeNumber(delta[k]);
  }
  return out;
}
function clamp0(n) {
  return n < 0 ? 0 : n;
}
function clampCounts(obj = {}, eps = 0) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = v < eps ? 0 : v;
  return out;
}
function pruneZeroKeys(obj = {}, eps = 0) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (Math.abs(Number(v) || 0) > eps) out[k] = v;
  return out;
}
function isEmptyMap(obj) {
  return !obj || Object.keys(obj).length === 0;
}
function isDailyEmpty(n) {
  return (
    safeNumber(n.revenue) === 0 &&
    safeNumber(n.ordersCount) === 0 &&
    isEmptyMap(n.itemsCount) &&
    isEmptyMap(n.paidByMethod) &&
    isEmptyMap(n.revenueByMethod) &&
    isEmptyMap(n.ordersByMethod) &&
    isEmptyMap(n.ordersByMode) &&
    isEmptyMap(n.deliveryByAddress)
  );
}
function normalizeMethod(m) {
  if (!m) return null;
  const s = String(m).toLowerCase();
  if (s.startsWith('efec')) return 'efectivo';
  if (s.startsWith('trans')) return 'transferencia';
  return 'otro';
}
function normalizeAddress(s) {
  return String(s).trim().replace(/\s+/g, ' ').toLowerCase();
}
//CUSTOMERS
const CUSTOMERS_COLL = 'customers';
export async function upsertCustomerFromOrder({
  address,
  phone,
  name,
  total = 0,
  businessDate,
  sign = +1,
}) {
  const addrRaw = String(address || '').trim();
  if (!addrRaw) {
    console.warn('[customers] address vacío, no upsert');
    return null;
  }

  const addressNorm = normalizeAddress(addrRaw);
  const coll = pb.collection(CUSTOMERS_COLL);

  let c = null;
  try {
    // IMPORTANTE: asegurá que el campo addressNorm exista en la colección
    c = await coll.getFirstListItem(`addressNorm = "${addressNorm}"`);
  } catch (e) {
    if (e?.status !== 404) {
      console.error('[customers] getFirstListItem error:', e?.status, e?.data || e);
      throw e; // que se vea en consola
    }
  }

  try {
    if (!c && sign < 0) {
      console.warn('[customers] restar cliente inexistente, noop:', addressNorm);
      return null;
    }

    if (!c) {
      const payload = {
        name: name || null,
        phone: phone || null,
        address: addrRaw, // guardo tal cual lo escribió el usuario
        addressNorm, // normalizado (TEXT, UNIQUE)
        ordersCount: 1,
        totalSpent: safeNumber(total),
        firstOrderDate: businessDate,
        lastOrderDate: businessDate,
      };
      const created = await coll.create(payload, { $autoCancel: false });
      console.log('[customers] creado:', created?.id, payload);
      return created;
    } else {
      const payload = {
        name: c.name ?? name ?? null,
        phone: c.phone ?? phone ?? null,
        address: addrRaw, // última address usada
        ordersCount: clamp0(safeNumber(c.ordersCount) + 1 * sign),
        totalSpent: clamp0(safeNumber(c.totalSpent) + safeNumber(total) * sign),
        lastOrderDate: businessDate,
      };
      const updated = await coll.update(c.id, payload, { $autoCancel: false });
      console.log('[customers] actualizado:', c.id, payload);
      return updated;
    }
  } catch (e) {
    console.error('[customers] create/update error:', e?.status, e?.data || e);
    throw e;
  }
}

export function detectFulfillment(direccion, checkFlag = null) {
  // String
  const raw = String(direccion ?? '').trim();
  const s = raw.toLowerCase();

  // Solo reconocer los valores explícitos de la UI. Buscar estas palabras
  // dentro de una dirección real provoca falsos "comer en el local".
  const isLocalCheck = [
    'local',
    'salon',
    'salón',
    'comer',
    'comer en el local',
    'comer acá',
    'comer aca',
    'mesa',
  ].includes(s);

  // Si ya traés el flag desde tu UI:
  if (checkFlag === true) return { mode: isLocalCheck ? 'local' : 'retiro', address: null };
  if (checkFlag === false) {
    const addr = extractAddress(direccion);
    return { mode: addr ? 'delivery' : (isLocalCheck ? 'local' : 'retiro'), address: addr };
  }

  // Objeto de dirección (ej: {calle, numero, piso, dpto, barrio})
  if (direccion && typeof direccion === 'object') {
    const addr = buildAddressFromObj(direccion);
    return { mode: addr ? 'delivery' : (isLocalCheck ? 'local' : 'retiro'), address: addr };
  }

  const pickupKeywords = [
    'retiro',
    'retira',
    'retirar',
    'pickup',
    'pick up',
    'take away',
    'takeaway',
    'local',
    'en local',
    'comer',
    'comer en el local',
    'comer acá',
    'comer aca',
    'salon',
    'salón',
    'mostrador',
    'paso',
    'pasa',
    'voy',
  ];
  const isPickup = pickupKeywords.some((k) => s === k);

  if (!raw || isPickup || isLocalCheck) {
    return { mode: isLocalCheck ? 'local' : 'retiro', address: null };
  }
  return { mode: 'delivery', address: raw };
}

/** Construye una dirección legible desde objeto */
function buildAddressFromObj(o = {}) {
  if (!o || typeof o !== 'object') return '';
  const parts = [
    o.calle ?? o.street ?? '',
    o.numero ?? o.number ?? '',
    o.piso ? `Piso ${o.piso}` : '',
    o.dpto ?? o.depto ?? o.departamento ?? '',
    o.barrio ?? '',
    o.localidad ?? o.ciudad ?? '',
  ]
    .map((x) => String(x).trim())
    .filter(Boolean);
  return parts.join(' ');
}

/** Extrae una dirección de cualquier forma */
function extractAddress(v) {
  if (!v) return '';
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'object') return buildAddressFromObj(v);
  return '';
}
