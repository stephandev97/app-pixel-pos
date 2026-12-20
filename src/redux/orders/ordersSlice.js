import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import { pb } from '../../lib/pb';
import { getOrdersCollectionName, isTestOrdersCollection } from '../../lib/ordersCollection';
import { isBaristaOrder } from '../../utils/cafeStockSync';
import { broadcastLanOrder, sendLanBaristaStatus } from '../../utils/lanSyncClient';
import { syncOrderPrintStatus } from '../../utils/orderPrintStatus';
import { playBaristaNotificationSound } from '../../utils/soundNotifications';
import { notifyWindowsOfAppOrder } from '../../utils/windowsNotifications';
import {
  computeBusinessDate,
  detectFulfillment,
  itemsCountFrom,
  upsertCustomerFromOrder,
  upsertDailyStatsJsonSmart,
} from '../../utils/stats';

// ---------- Helpers de persistencia ----------
const PENDING_KEY = 'orders_pending_v1';

const buildTodayOrdersFilter = (businessDate, showAppOrders) => {
  const filters = [`businessDate = "${businessDate}"`];
  if (!showAppOrders) filters.push('source != "app"');
  return filters.join(' && ');
};

function normalizePaymentFields({
  pago,
  total,
  pagoDetalle,
  pagoEfectivo,
  pagoMp,
  pagoDebito,
  method,
}) {
  let ef = Number(pagoEfectivo || 0);
  let mp = Number(pagoMp || 0);
  let db = Number(pagoDebito || 0);

  // ✅ Si vino débito explícito o method=debito, no lo conviertas a efectivo
  const isDebito =
    String(method || '').toLowerCase() === 'debito' ||
    String(pagoDetalle || '')
      .toLowerCase()
      .includes('débito') ||
    String(pagoDetalle || '')
      .toLowerCase()
      .includes('debito') ||
    db > 0;

  if (isDebito) {
    // blindaje: dejamos efectivo y mp en 0, y débito como venga (o total)
    if (db === 0) db = Number(total || pago || 0);
    return { pagoEfectivo: 0, pagoMp: 0, pagoDebito: db };
  }

  // Si es mixto y no vino desglosado, intentar parsear del texto ("EF $2000 + MP $8600")
  if (String(pago) === 'Mixto' && ef === 0 && mp === 0 && typeof pagoDetalle === 'string') {
    const m = pagoDetalle.match(/EF\s*\$?\s*([\d.,]+)\s*\+\s*MP\s*\$?\s*([\d.,]+)/i);
    if (m) {
      const toNum = (s) => Number(String(s).replace(/[^\d.-]/g, '')) || 0;
      ef = toNum(m[1]);
      mp = toNum(m[2]);
    }
  }

  // Si pago es número → asumimos todo EF (solo si no es débito)
  if (typeof pago === 'number' && ef === 0 && mp === 0 && db === 0) {
    ef = Number(pago || 0);
  }

  // Si es Transferencia y no vino desglose → todo MP == total
  if (String(pago).toLowerCase().includes('transferencia') && ef === 0 && mp === 0) {
    mp = Number(total || 0);
  }

  return { pagoEfectivo: ef, pagoMp: mp, pagoDebito: db };
}

function detectPayment(pago, fallbackRevenue) {
  const isFiniteNumber = (v) =>
    typeof v === 'number'
      ? Number.isFinite(v)
      : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));

  if (isFiniteNumber(pago)) {
    const num = Number(pago);
    return { method: 'efectivo', paidAmount: num, revenueAmount: Number(fallbackRevenue || 0) };
  }
  if (String(pago).toLowerCase().includes('transferencia')) {
    const rev = Number(fallbackRevenue || 0);
    return { method: 'transferencia', paidAmount: rev, revenueAmount: rev };
  }
  const rev = Number(fallbackRevenue || 0);
  return { method: 'otro', paidAmount: rev, revenueAmount: rev };
}

const TEST_ORDERS_KEY = 'pixel_pos_test_orders_v1';

const loadTestOrdersFromStorage = () => {
  try {
    return JSON.parse(localStorage.getItem(TEST_ORDERS_KEY) || '[]');
  } catch {
    return [];
  }
};

const saveTestOrdersToStorage = (testOrders) => {
  try {
    localStorage.setItem(TEST_ORDERS_KEY, JSON.stringify(testOrders));
  } catch {
    // ignore
  }
};

const loadPendingFromStorage = () => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
  } catch {
    return [];
  }
};

const savePendingToStorage = (orders) => {
  try {
    const onlyPending = orders.filter(
      (o) => o.pending === true && !o.isTestOrder && !(typeof o.id === 'string' && o.id.startsWith('local-test-'))
    );
    localStorage.setItem(PENDING_KEY, JSON.stringify(onlyPending));
  } catch {
    // manejo futuro
  }
};

const pbToOrder = (rec) => ({
  id: rec.id,
  number: rec.number ?? rec.id,
  direccion: rec.direccion ?? '',
  total: Number(rec.total ?? 0),
  pago: rec.pago ?? '',
  cambio: Number(rec.cambio ?? 0),
  check: !!rec.check,
  items: Array.isArray(rec.items) ? rec.items : [],
  hora: rec.hora ?? '',
  created: rec.created,
  updated: rec.updated,
  clientCreatedAt: rec.clientCreatedAt ?? null,

  // -------- NUEVO: campos de pago y metadata --------
  pagoEfectivo: Number(rec.pagoEfectivo ?? 0),
  pagoMp: Number(rec.pagoMp ?? 0),
  pagoDetalle: rec.pagoDetalle ?? null,
  method: rec.method ?? null,
  paidAmount: rec.paidAmount ?? null,
  revenueAmount: rec.revenueAmount ?? null,
  businessDate: rec.businessDate ?? rec.day ?? null,
  scheduledStart: rec.scheduledStart || '',
  scheduledEnd: rec.scheduledEnd || '',
  prepareAt: rec.prepareAt || '',
  mode: rec.mode ?? null,
  address: rec.address ?? null,
  phone: rec.phone ?? null,
  name: rec.name ?? null,

  // cliente y monedas
  client: rec.client ?? rec.clientId ?? null,
  points: Number(rec.points ?? 0),
  pointsClaimed: !!rec.pointsClaimed,
  copied: !!rec.copied,
  enviado: rec.enviado ?? null,
  entregado: rec.entregado ?? null,

  pagoDebito: Number(rec.pagoDebito ?? 0),
  baristaDone: !!rec.baristaDone,
  source: rec.source ?? null,
  deliveryId: rec.deliveryId ?? null,
  progress: rec.progress ?? (String(rec.source || '').trim().toLowerCase() === 'app' ? 'pending' : null),
});

export const hydrateOrdersFromPocket = createAsyncThunk(
  'orders/hydrate',
  async ({ page = 1, perPage = 10 }, { getState, rejectWithValue }) => {
    try {
      const startOfBusinessDay = computeBusinessDate(new Date(), 3);
      const showAppOrders = getState()?.actions?.showAppOrders === true;
      const filter = buildTodayOrdersFilter(startOfBusinessDay, showAppOrders);
      const collection = getOrdersCollectionName();

      const list = await pb.collection(collection).getList(page, perPage, {
        filter,
        sort: '-clientCreatedAt,-created',
      });

      return { ...list, collection };
    } catch (err) {
      return rejectWithValue(err?.message || 'Error al hidratar pedidos');
    }
  }
);

export const fetchTotalOrdersCount = createAsyncThunk(
  'orders/fetchTotalOrdersCount',
  async (_, { rejectWithValue }) => {
    try {
      const startOfBusinessDay = computeBusinessDate(new Date(), 3);
      const filter = `businessDate = "${startOfBusinessDay}"`;

      const totalCount = await pb
        .collection(getOrdersCollectionName())
        .getList(1, 1, { filter })
        .then((res) => res.totalItems);
      return totalCount;
    } catch (err) {
      return rejectWithValue(err?.message || 'Error al obtener el conteo total');
    }
  }
);

export const fetchMoreOrders = createAsyncThunk(
  'orders/fetchMoreOrders',
  async (_, { getState, rejectWithValue }) => {
    try {
      const { pagination } = getState().orders;
      if (!pagination.hasMore) return null;

      const nextPage = pagination.page + 1;
      const startOfBusinessDay = computeBusinessDate(new Date(), 3);
      const showAppOrders = getState()?.actions?.showAppOrders === true;
      const filter = buildTodayOrdersFilter(startOfBusinessDay, showAppOrders);

      const collection = getOrdersCollectionName();
      const list = await pb.collection(collection).getList(nextPage, 10, {
        filter,
        sort: '-clientCreatedAt,-created',
      });

      return { ...list, collection };
    } catch (err) {
      return rejectWithValue(err?.message || 'Error al obtener más pedidos');
    }
  }
);

export const hydrateAllTodayOrders = createAsyncThunk(
  'orders/hydrateAllToday',
  async ({ collection: requestedCollection } = {}, { getState, rejectWithValue }) => {
    try {
      const startOfBusinessDay = computeBusinessDate(new Date(), 3);
      const showAppOrders = getState()?.actions?.showAppOrders === true;
      const filter = buildTodayOrdersFilter(startOfBusinessDay, showAppOrders);
      const perPage = 20;
      let page = 1;
      let allItems = [];
      const collection = requestedCollection || getOrdersCollectionName();

      const first = await pb.collection(collection).getList(page, perPage, {
        filter,
        sort: '-clientCreatedAt,-created',
      });

      allItems = [...first.items];
      const totalPages = first.totalPages || 1;
      const totalItems = first.totalItems || allItems.length;

      while (page < totalPages) {
        page += 1;
        const next = await pb.collection(collection).getList(page, perPage, {
          filter,
          sort: '-clientCreatedAt,-created',
        });
        allItems.push(...next.items);
      }

      return {
        collection,
        items: allItems,
        page,
        perPage,
        totalItems,
        totalPages,
      };
    } catch (err) {
      return rejectWithValue(err?.message || 'Error al cargar todos los pedidos del día');
    }
  }
);

export const fetchTodayPendingOrders = createAsyncThunk(
  'orders/fetchTodayPendingOrders',
  async (_, { getState, rejectWithValue }) => {
    try {
      const startOfBusinessDay = computeBusinessDate(new Date(), 3);
      const showAppOrders = getState()?.actions?.showAppOrders === true;
      const filter = `${buildTodayOrdersFilter(startOfBusinessDay, showAppOrders)} && direccion != "Retiro" && copied != true`;

      const collection = getOrdersCollectionName();
      const res = await pb.collection(collection).getList(1, 50, {
        filter,
        sort: '-clientCreatedAt,-created',
      });

      return {
        collection,
        totalItems: res.totalItems,
        items: res.items.map(pbToOrder),
      };
    } catch (err) {
      return rejectWithValue(err?.message || 'Error al obtener pedidos pendientes del día');
    }
  }
);

export const addOrderOnBoth = createAsyncThunk(
  'orders/addOrderOnBoth',
  async (payload, { dispatch, getState }) => {
    const isTestMode = Boolean(getState()?.actions?.isTestMode);
    const localId = (isTestMode ? 'local-test-' : 'local-') + Date.now();
    const orderData = {
      ...payload,
      isTestOrder: isTestMode,
      clientCreatedAt: payload.clientCreatedAt ?? Date.now(),
    };

    // Si estamos en Modo Prueba, guardamos la orden en la collection `orders_test` de PocketBase.
    // Solo si no hay conexión o falla el servidor, queda como orden de prueba local (no se sincroniza a `orders`).
    if (isTestMode) {
      const testCollection = getOrdersCollectionName();
      if (navigator.onLine && isTestOrdersCollection(testCollection)) {
        try {
          const { isTestOrder: _isTestOrder, ...testData } = orderData;
          const { pagoEfectivo, pagoMp, pagoDebito } = normalizePaymentFields(testData);
          const created = await pb.collection(testCollection).create({
            ...testData,
            pagoEfectivo,
            pagoMp,
            pagoDebito,
          });
          const order = pbToOrder(created);
          broadcastLanOrder(order, 'new');
          return order;
        } catch (err) {
          console.error('Error creando orden en orders_test, guardando como prueba local:', err);
        }
      }
      const localOrder = { ...orderData, id: localId, clientId: localId, pending: false, isTestOrder: true };
      broadcastLanOrder(localOrder, 'new');
      return localOrder;
    }

    // Si estamos offline, guardamos localmente y retornamos la orden local.
    if (!navigator.onLine) {
      const localOrder = { ...orderData, id: localId, clientId: localId, pending: true };
      dispatch(ordersSlice.actions.addLocalOrder(localOrder));
      broadcastLanOrder(localOrder, 'new');
      return localOrder;
    }

    // Si estamos online, intentamos crearla en el servidor.
    try {
      const { pagoEfectivo, pagoMp, pagoDebito } = normalizePaymentFields(orderData);
      const created = await pb.collection('orders').create({
        ...orderData,
        pagoEfectivo,
        pagoMp,
        pagoDebito,
      });
      const order = pbToOrder(created);
      broadcastLanOrder(order, 'new');
      return order;
    } catch (err) {
      // Si falla, guardamos localmente y retornamos la orden local.
      console.error('Error creando orden en servidor, guardando localmente:', err);
      const localOrder = { ...orderData, id: localId, clientId: localId, pending: true };
      dispatch(ordersSlice.actions.addLocalOrder(localOrder));
      broadcastLanOrder(localOrder, 'new');
      return localOrder;
    }
  }
);

export const removeOrderFromBoth = createAsyncThunk(
  'orders/removeOrderFromBoth',
  async ({ id, number, reason }, { getState, rejectWithValue }) => {
    try {
      const orders = getState()?.orders?.orders ?? [];
      const testOrders = getState()?.orders?.testOrders ?? [];
      let target =
        orders.find((o) => (id && o.id === id) || (number && o.number === number)) ||
        testOrders.find((o) => (id && o.id === id) || (number && o.number === number));

      if (!target && id && id.startsWith('local-test-')) {
        broadcastLanOrder({ id }, 'delete');
        return { id };
      }

      const collection = getOrdersCollectionName();

      if (!target) {
        if (id) {
          target = await pb.collection(collection).getOne(id);
        } else if (number) {
          target = await pb.collection(collection).getFirstListItem(`number="${number}"`);
        }
      }
      if (!target) return rejectWithValue('Orden no encontrada');

      // Si es una orden de prueba o local (pending), solo la borramos del estado y retornamos.
      if (target.isTestOrder || (typeof target.id === 'string' && target.id.startsWith('local-test-')) || target.pending) {
        broadcastLanOrder({ id: target.id }, 'delete');
        return { id: target.id };
      }

      // Modo Prueba: se borra de orders_test sin registrar eliminación ni tocar estadísticas
      if (isTestOrdersCollection(collection)) {
        await pb.collection(collection).delete(target.id);
        broadcastLanOrder({ id: target.id }, 'delete');
        return { id: target.id, number: target.number };
      }

      await pb.collection(collection).delete(target.id);
      broadcastLanOrder({ id: target.id }, 'delete');

      try {
        const deletedAtIso = new Date().toISOString();
        const createdMs =
          typeof target.clientCreatedAt === 'number'
            ? target.clientCreatedAt
            : target.created
              ? new Date(target.created).getTime()
              : Date.now();
        const createdDate = new Date(createdMs);
        const dayForLog = target.businessDate || computeBusinessDate(createdDate, 3);
        const { method: detectedMethod, revenueAmount: detectedRevenue } = detectPayment(
          target.pago,
          target.total
        );
        const method = target.method ?? detectedMethod ?? null;
        const revenueAmount = Number(target.revenueAmount ?? detectedRevenue ?? 0);
        const ef = Number(target.pagoEfectivo ?? 0);
        const mp = Number(target.pagoMp ?? 0);
        const db = Number(target.pagoDebito ?? 0);
        const paidAmount =
          target.paidAmount && typeof target.paidAmount === 'object'
            ? target.paidAmount
            : ef || mp || db
              ? {
                  ...(ef ? { efectivo: ef } : {}),
                  ...(mp ? { transferencia: mp } : {}),
                  ...(db ? { debito: db } : {}),
                }
              : method
                ? { [method]: revenueAmount }
                : {};
        const { mode, address } = target?.mode
          ? {
              mode: target.mode,
              address: target.mode === 'delivery' ? target.address || target.direccion : null,
            }
          : detectFulfillment(target.direccion);

        await pb.collection('order_deletions').create({
          orderId: target.id,
          number: target.number ?? target.id,
          businessDate: dayForLog,
          deletedAt: deletedAtIso,
          total: Number(target.total ?? 0),
          reason: String(reason || '').trim() || null,
          method,
          revenueAmount,
          paidAmount,
          pagoEfectivo: ef,
          pagoMp: mp,
          pagoDebito: db,
          mode,
          address,
          phone: target.phone ?? null,
          name: target.name ?? null,
          itemsCount: itemsCountFrom(target.items),
          clientCreatedAt: new Date(createdMs).toISOString(),
          items: Array.isArray(target.items) ? target.items : [],
        });
      } catch (_) {
        void 0;
      }

      const createdMs =
        typeof target.clientCreatedAt === 'number'
          ? target.clientCreatedAt
          : target.created
            ? new Date(target.created).getTime()
            : Date.now();
      const createdDate = new Date(createdMs);
      const day = target.businessDate || computeBusinessDate(createdDate, 3);

      const { method: detectedMethod, revenueAmount: detectedRevenue } = detectPayment(
        target.pago,
        target.total
      );
      const method = target.method ?? detectedMethod ?? null;
      const revenueAmount = Number(target.revenueAmount ?? detectedRevenue ?? 0);

      const ef = Number(target.pagoEfectivo ?? 0);
      const mp = Number(target.pagoMp ?? 0);
      const db = Number(target.pagoDebito ?? 0);
      let paidAmount =
        target.paidAmount && typeof target.paidAmount === 'object'
          ? target.paidAmount
          : ef || mp || db
            ? {
                ...(ef ? { efectivo: ef } : {}),
                ...(mp ? { transferencia: mp } : {}),
                ...(db ? { debito: db } : {}),
              }
            : method
              ? { [method]: revenueAmount }
              : {};

      const { mode, address } = target?.mode
        ? {
            mode: target.mode,
            address: target.mode === 'delivery' ? target.address || target.direccion : null,
          }
        : detectFulfillment(target.direccion);

      await upsertDailyStatsJsonSmart({
        day,
        addRevenue: revenueAmount,
        addOrders: 1,
        addItems: itemsCountFrom(target.items),
        paidAmount,
        method,
        mode,
        address,
        sign: -1,
        pruneZero: true,
        deleteIfEmpty: true,
      });

      if (mode === 'delivery' && address) {
        await upsertCustomerFromOrder({
          address,
          phone: target.phone ?? null,
          name: target.name ?? null,
          total: revenueAmount,
          businessDate: day,
          sign: -1,
          pruneZero: true,
          deleteIfEmpty: true,
        });
      }

      return { id: target.id, number: target.number };
    } catch (err) {
      console.error('Error al borrar orden:', err?.status, err?.data || err);
      return rejectWithValue(err?.data || String(err));
    }
  }
);

export const subscribeOrdersRealtime = createAsyncThunk(
  'orders/subscribeRealtime',
  async ({ collection: requestedCollection, showAppOrders = true, onlyBarista = false } = {}, { dispatch }) => {
    try {
      const collection = requestedCollection || getOrdersCollectionName();
      const unsub = await pb.collection(collection).subscribe('*', (e) => {
        if (e.action === 'create' || e.action === 'update') {
          const ord = pbToOrder(e.record);
          if (onlyBarista && !isBaristaOrder(ord)) return;
          dispatch(ordersSlice.actions.upsertOrder(ord));
          if (e.action === 'create' && String(ord.source || '').trim().toLowerCase() === 'app') {
            notifyWindowsOfAppOrder(ord);
          }
          if (e.action === 'create' && isBaristaOrder(ord)) {
            playBaristaNotificationSound(ord.id);
          }
        } else if (e.action === 'delete') {
          dispatch(ordersSlice.actions.removeOrderById(e.record.id));
        }
      }, showAppOrders ? undefined : { filter: 'source != "app"' });
      return unsub;
    } catch (err) {
      console.error('Failed to subscribe to orders:', err);
      throw err;
    }
  }
);

export const syncPendingOrders = createAsyncThunk(
  'orders/syncPendingOrders',
  async (_, { getState, dispatch }) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const state = getState();
    const statePendings = state?.orders?.orders?.filter((o) => o.pending && !o.isTestOrder) || [];
    const storagePendings = loadPendingFromStorage().filter((o) => o.pending && !o.isTestOrder);

    // Unir sin duplicados por id
    const pendingMap = new Map();
    for (const o of storagePendings) {
      if (o?.id) pendingMap.set(o.id, o);
    }
    for (const o of statePendings) {
      if (o?.id) pendingMap.set(o.id, o);
    }
    const pendings = Array.from(pendingMap.values());
    if (pendings.length === 0) return;

    for (const p of pendings) {
      try {
        let existingOrder = null;
        if (p.clientCreatedAt) {
          try {
            existingOrder = await pb
              .collection('orders')
              .getFirstListItem(`clientCreatedAt="${p.clientCreatedAt}"`);
          } catch (e) {
            // 404 significa que la orden no existe en el servidor aún (caso esperado)
            if (e.status !== 404) {
              console.warn('Error verificando pedido existente por clientCreatedAt:', e);
            }
          }
        }

        if (existingOrder) {
          dispatch(
            ordersSlice.actions.markOrderSynced({
              localId: p.id,
              serverOrder: pbToOrder(existingOrder),
            })
          );
          continue;
        }

        const { pagoEfectivo, pagoMp, pagoDebito } = normalizePaymentFields(p);

        // Excluimos id, pending, isTestOrder, clientId para que PB genere su ID
        const { id, pending, isTestOrder, clientId, ...restOfOrder } = p;

        const payload = {
          ...restOfOrder,
          pagoEfectivo,
          pagoMp,
          pagoDebito,
          clientCreatedAt: p.clientCreatedAt ?? Date.now(),
        };

        const created = await pb.collection('orders').create(payload);
        dispatch(
          ordersSlice.actions.markOrderSynced({
            localId: p.id,
            serverOrder: pbToOrder(created),
          })
        );

        // Sincronizar estadísticas diarias en daily_stats (no bloqueante)
        try {
          const statsDay =
            p.businessDate ||
            computeBusinessDate(new Date(payload.clientCreatedAt), 3);
          const revAmount = Number(p.revenueAmount ?? p.total ?? 0);
          const pAmount =
            p.paidAmount && Object.keys(p.paidAmount).length > 0
              ? p.paidAmount
              : pagoEfectivo
                ? { efectivo: pagoEfectivo }
                : pagoMp
                  ? { transferencia: pagoMp }
                  : pagoDebito
                    ? { debito: pagoDebito }
                    : {};
          await upsertDailyStatsJsonSmart({
            day: statsDay,
            addRevenue: revAmount,
            addOrders: 1,
            addItems: itemsCountFrom(p.items || []),
            paidAmount: pAmount,
            method: Object.keys(pAmount).length ? null : p.method,
            mode: p.mode,
            address: p.address,
            sign: +1,
            pruneZero: true,
            deleteIfEmpty: false,
          });
        } catch (statsErr) {
          console.warn('Error actualizando daily_stats para orden sincronizada (non-blocking):', statsErr);
        }
      } catch (e) {
        console.error('Failed to sync pending order:', e);
      }
    }
  }
);

export const updateOrderPayment = createAsyncThunk(
  'orders/updatePayment',
  async ({ id, payload }, { dispatch, getState, rejectWithValue }) => {
    try {
      const state = getState();
      const orders = state?.orders?.orders ?? [];
      const testOrders = state?.orders?.testOrders ?? [];
      const target = orders.find((o) => o.id === id) || testOrders.find((o) => o.id === id);
      if (!target) return rejectWithValue('Orden no encontrada en el estado local');

      if (
        target.isTestOrder ||
        String(id).startsWith('local-test-') ||
        String(id).startsWith('mock-')
      ) {
        const updatedTestOrder = { ...target, ...payload };
        dispatch(ordersSlice.actions.upsertOrder(updatedTestOrder));
        broadcastLanOrder(updatedTestOrder, 'update');
        return updatedTestOrder;
      }

      // 1) Obtener datos viejos para restar de stats
      const createdMs =
        typeof target.clientCreatedAt === 'number'
          ? target.clientCreatedAt
          : target.created
            ? new Date(target.created).getTime()
            : Date.now();
      const createdDate = new Date(createdMs);
      const day = target.businessDate || computeBusinessDate(createdDate, 3);

      const { method: oldMethod, revenueAmount: oldRevenue } = detectPayment(
        target.pago,
        target.total
      );
      const methodBefore = target.method ?? oldMethod ?? null;
      const revenueBefore = Number(target.revenueAmount ?? oldRevenue ?? 0);
      const efBefore = Number(target.pagoEfectivo ?? 0);
      const mpBefore = Number(target.pagoMp ?? 0);
      const dbBefore = Number(target.pagoDebito ?? 0);

      const paidBefore =
        target.paidAmount && typeof target.paidAmount === 'object'
          ? target.paidAmount
          : efBefore || mpBefore || dbBefore
            ? {
                ...(efBefore ? { efectivo: efBefore } : {}),
                ...(mpBefore ? { transferencia: mpBefore } : {}),
                ...(dbBefore ? { debito: dbBefore } : {}),
              }
            : methodBefore
              ? { [methodBefore]: revenueBefore }
              : {};
      // 2) Actualizar en PocketBase
      const collection = getOrdersCollectionName();
      const updatedRecord = await pb.collection(collection).update(id, payload);
      const updatedOrder = pbToOrder(updatedRecord);
      dispatch(ordersSlice.actions.upsertOrder(updatedOrder));
      broadcastLanOrder(updatedOrder, 'update');

      // Modo Prueba (orders_test): no se tocan las estadísticas
      if (isTestOrdersCollection(collection)) return updatedOrder;

      // 3) Obtener datos nuevos para sumar a stats
      const methodAfter = updatedOrder.method ?? null;
      const revenueAfter = Number(updatedOrder.revenueAmount ?? updatedOrder.total ?? 0);
      const efAfter = Number(updatedOrder.pagoEfectivo ?? 0);
      const mpAfter = Number(updatedOrder.pagoMp ?? 0);
      const dbAfter = Number(updatedOrder.pagoDebito ?? 0);

      const paidAfter =
        updatedOrder.paidAmount && typeof updatedOrder.paidAmount === 'object'
          ? updatedOrder.paidAmount
          : efAfter || mpAfter || dbAfter
            ? {
                ...(efAfter ? { efectivo: efAfter } : {}),
                ...(mpAfter ? { transferencia: mpAfter } : {}),
                ...(dbAfter ? { debito: dbAfter } : {}),
              }
            : methodAfter
              ? { [methodAfter]: revenueAfter }
              : {};

      // 4) Actualizar stats (restar viejo, sumar nuevo)
      try {
        await upsertDailyStatsJsonSmart({
          day,
          addRevenue: revenueBefore,
          addOrders: 0,
          addItems: {},
          paidAmount: paidBefore,
          method: Object.keys(paidBefore).length ? null : methodBefore,
          mode: null,
          address: null,
          sign: -1,
          pruneZero: true,
          deleteIfEmpty: false,
        });

        await upsertDailyStatsJsonSmart({
          day,
          addRevenue: revenueAfter,
          addOrders: 0,
          addItems: {},
          paidAmount: paidAfter,
          method: Object.keys(paidAfter).length ? null : methodAfter,
          mode: null,
          address: null,
          sign: 1,
          pruneZero: true,
          deleteIfEmpty: false,
        });
      } catch (statsErr) {
        console.warn('Pago actualizado, pero no se pudieron actualizar las estadísticas:', statsErr);
      }

      return updatedOrder;
    } catch (err) {
      console.error('Error al actualizar pago:', err?.status, err?.data || err);
      return rejectWithValue(err?.data || String(err));
    }
  }
);

export const setOrderBaristaStatus = createAsyncThunk(
  'orders/setBaristaStatus',
  async ({ id, baristaDone, collection: requestedCollection }, { dispatch, rejectWithValue }) => {
    // 1) Actualización inmediata en Redux local para respuesta visual instantánea
    dispatch(ordersSlice.actions.upsertOrder({ id, baristaDone: !!baristaDone }));

    // 2) Sincronización LAN instantánea (Tablet -> PC o PC -> Tablets)
    sendLanBaristaStatus(id, baristaDone);
    broadcastLanOrder({ id, baristaDone: !!baristaDone }, 'update');

    // Si es un pedido de prueba o local, no enviamos a PocketBase
    if (!id || String(id).startsWith('local-test-') || String(id).startsWith('mock-')) {
      return { id, baristaDone: !!baristaDone };
    }

    // 3) Actualizar PocketBase para que replique a todos los dispositivos por realtime
    try {
      const updated = await pb
        .collection(requestedCollection || getOrdersCollectionName())
        .update(id, { baristaDone: !!baristaDone });
      const order = pbToOrder(updated);
      dispatch(ordersSlice.actions.upsertOrder(order));
      broadcastLanOrder(order, 'update');
      return { id, baristaDone: !!updated.baristaDone };
    } catch (err) {
      console.warn('Error al actualizar baristaDone en PocketBase:', err);
      // No dejar la comanda como lista solo en esta PC si PocketBase rechazó
      // el cambio. Se revierte también por LAN para conservar una única verdad.
      const previousValue = !baristaDone;
      dispatch(ordersSlice.actions.upsertOrder({ id, baristaDone: previousValue }));
      sendLanBaristaStatus(id, previousValue);
      broadcastLanOrder({ id, baristaDone: previousValue }, 'update');
      return rejectWithValue(err?.message || 'No se pudo guardar el estado del barista');
    }
  }
);

export const updateOrderProgress = createAsyncThunk(
  'orders/updateProgress',
  async ({ id, progress }, { dispatch, getState, rejectWithValue }) => {
    const timestamp = new Date().toISOString();
    const ordersState = getState()?.orders;
    const targetOrder = [...(ordersState?.orders || []), ...(ordersState?.testOrders || [])]
      .find((order) => String(order?.id) === String(id));
    const completeBarista =
      (progress === 'dispatched' || progress === 'ready') &&
      isBaristaOrder(targetOrder) &&
      !targetOrder?.baristaDone;
    const enviado =
      progress === 'dispatched' || progress === 'ready'
        ? timestamp
        : undefined;
    const entregado =
      progress === 'delivered' || progress === 'pickedup'
        ? timestamp
        : undefined;
    const progressUpdate = {
      id,
      progress,
      ...(completeBarista ? { baristaDone: true } : {}),
      ...(enviado ? { enviado } : {}),
      ...(entregado ? { entregado } : {}),
    };

    // 1) Actualización inmediata en Redux local para respuesta visual instantánea
    dispatch(ordersSlice.actions.upsertOrder(progressUpdate));

    // 2) Sincronización LAN instantánea (Tablet -> PC o PC -> Tablets)
    broadcastLanOrder(progressUpdate, 'update');

    // Si es un pedido de prueba o local, no enviamos a PocketBase
    if (!id || String(id).startsWith('local-test-') || String(id).startsWith('mock-')) {
      return progressUpdate;
    }

    // 3) Actualizar PocketBase para que replique a la app web y otros dispositivos por realtime
    try {
      const updated = await pb.collection(getOrdersCollectionName()).update(id, {
        progress,
        ...(completeBarista ? { baristaDone: true } : {}),
        ...(enviado ? { enviado } : {}),
        ...(entregado ? { entregado } : {}),
      });
      const order = pbToOrder(updated);
      dispatch(ordersSlice.actions.upsertOrder(order));
      broadcastLanOrder(order, 'update');
      return {
        id,
        progress: updated.progress,
        baristaDone: !!updated.baristaDone,
        enviado: updated.enviado ?? null,
        entregado: updated.entregado ?? null,
      };
    } catch (err) {
      console.warn('Error al actualizar progress en PocketBase:', err);
      return { ...progressUpdate, offline: true };
    }
  }
);

export const updateOrderItems = createAsyncThunk(
  'orders/updateItems',
  async ({ id, items, total, progress }, { dispatch, getState, rejectWithValue }) => {
    try {
      const state = getState();
      const orders = state?.orders?.orders ?? [];
      const testOrders = state?.orders?.testOrders ?? [];
      const target =
        orders.find((o) => o.id === id) ||
        testOrders.find((o) => o.id === id) ||
        {};
      if (
        target.enviado ||
        target.copied ||
        ['dispatched', 'ready', 'delivered', 'pickedup'].includes(
          String(target.progress || '').toLowerCase()
        )
      ) {
        return rejectWithValue('Este pedido ya fue enviado y no se puede editar.');
      }

      const newTotal = Number(total ?? target.total ?? 0);
      const oldTotal = Number(target.total ?? 0);
      const methodNorm = String(target.method || '').toLowerCase();

      let nextPago = target.pago;
      let nextEf = Number(target.pagoEfectivo || 0);
      let nextMp = Number(target.pagoMp || 0);
      let nextDb = Number(target.pagoDebito || 0);

      if (methodNorm === 'transferencia' || (!methodNorm && nextMp > 0 && nextEf === 0)) {
        nextMp = newTotal;
        if (!Number.isNaN(Number(target.pago))) nextPago = String(newTotal);
      } else if (methodNorm === 'debito' || nextDb > 0) {
        nextDb = newTotal;
        if (!Number.isNaN(Number(target.pago))) nextPago = String(newTotal);
      } else if (methodNorm === 'efectivo' || nextEf > 0) {
        // Si abonaba exacto con el total anterior, actualizamos al nuevo total;
        // si abonaba con un billete mayor, mantenemos el billete si sigue alcanzando
        if (nextEf === oldTotal || nextEf < newTotal) {
          nextEf = newTotal;
          nextPago = String(newTotal);
        }
      } else {
        nextPago = String(newTotal);
      }

      const patch = {
        items,
        total: newTotal,
        revenueAmount: newTotal,
        pago: nextPago,
        pagoEfectivo: nextEf,
        pagoMp: nextMp,
        pagoDebito: nextDb,
        ...(progress ? { progress } : {}),
      };

      // 1) Actualización inmediata en Redux y LAN
      dispatch(ordersSlice.actions.upsertOrder({ id, ...patch }));
      broadcastLanOrder({ id, ...patch }, 'update');

      if (
        !id ||
        target.isTestOrder ||
        String(id).startsWith('local-test-') ||
        String(id).startsWith('mock-') ||
        target.pending
      ) {
        return { id, ...patch };
      }

      // 2) Actualizar en PocketBase
      const pbPayload = {
        ...patch,
        total: String(newTotal),
        pago: String(nextPago ?? newTotal),
        pagoEfectivo: String(nextEf),
        pagoMp: String(nextMp),
        pagoDebito: String(nextDb),
      };
      const collection = getOrdersCollectionName();
      const updatedRecord = await pb.collection(collection).update(id, pbPayload);
      const updatedOrder = pbToOrder(updatedRecord);
      dispatch(ordersSlice.actions.upsertOrder(updatedOrder));
      broadcastLanOrder(updatedOrder, 'update');

      // Modo Prueba (orders_test): no se tocan las estadísticas
      if (isTestOrdersCollection(collection)) return updatedOrder;

      // 3) Actualizar daily_stats (restar anterior, sumar nuevo) de forma no bloqueante
      try {
        const createdMs =
          typeof target.clientCreatedAt === 'number'
            ? target.clientCreatedAt
            : target.created
              ? new Date(target.created).getTime()
              : Date.now();
        const day = target.businessDate || computeBusinessDate(new Date(createdMs), 3);
        const { method: oldMethod, revenueAmount: oldRev } = detectPayment(target.pago, oldTotal);
        const methodBefore = target.method ?? oldMethod ?? null;
        const revBefore = Number(target.revenueAmount ?? oldRev ?? oldTotal);
        const efBefore = Number(target.pagoEfectivo ?? 0);
        const mpBefore = Number(target.pagoMp ?? 0);
        const dbBefore = Number(target.pagoDebito ?? 0);
        const paidBefore =
          efBefore || mpBefore || dbBefore
            ? {
                ...(efBefore ? { efectivo: efBefore } : {}),
                ...(mpBefore ? { transferencia: mpBefore } : {}),
                ...(dbBefore ? { debito: dbBefore } : {}),
              }
            : methodBefore
              ? { [methodBefore]: revBefore }
              : {};

        const paidAfter =
          nextEf || nextMp || nextDb
            ? {
                ...(nextEf ? { efectivo: nextEf } : {}),
                ...(nextMp ? { transferencia: nextMp } : {}),
                ...(nextDb ? { debito: nextDb } : {}),
              }
            : methodBefore
              ? { [methodBefore]: newTotal }
              : {};

        await upsertDailyStatsJsonSmart({
          day,
          addRevenue: revBefore,
          addOrders: 0,
          addItems: itemsCountFrom(target.items || []),
          paidAmount: paidBefore,
          method: Object.keys(paidBefore).length ? null : methodBefore,
          mode: null,
          address: null,
          sign: -1,
          pruneZero: true,
          deleteIfEmpty: false,
        });

        await upsertDailyStatsJsonSmart({
          day,
          addRevenue: newTotal,
          addOrders: 0,
          addItems: itemsCountFrom(items || []),
          paidAmount: paidAfter,
          method: Object.keys(paidAfter).length ? null : methodBefore,
          mode: null,
          address: null,
          sign: 1,
          pruneZero: true,
          deleteIfEmpty: false,
        });
      } catch (statsErr) {
        console.warn('Error actualizando daily_stats al editar items:', statsErr);
      }

      return updatedOrder;
    } catch (err) {
      console.error('Error al actualizar items del pedido:', err);
      return rejectWithValue(err?.message || String(err));
    }
  }
);

// ---------- Slice ----------
const initialState = {
  orders: loadPendingFromStorage(), // arrancamos con los pending guardados
  testOrders: loadTestOrdersFromStorage(),
  status: 'idle',
  error: null,
  totalOrdersCount: 0,
  pagination: {
    page: 0,
    perPage: 10,
    totalItems: 0,
    totalPages: 0,
    hasMore: false,
  },
  lastCreatedOrder: null,
  // Collection de PocketBase de la que provienen los pedidos cargados ('orders' | 'orders_test')
  ordersCollection: null,
};

// Si cambió la collection de origen (al entrar/salir del Modo Prueba), descartamos los pedidos
// del servidor cargados de la otra collection, conservando pendientes offline y pruebas locales.
const resetOrdersIfCollectionChanged = (s, collection) => {
  if (!collection || s.ordersCollection === collection) return;
  s.orders = (s.orders || []).filter(
    (o) =>
      o?.pending || o?.isTestOrder || (typeof o?.id === 'string' && o.id.startsWith('local-test-'))
  );
  s.ordersCollection = collection;
};

const ordersSlice = createSlice({
  name: 'orders',
  initialState,
  reducers: {
    addTestOrder(state, { payload }) {
      if (!payload) return;
      if (!Array.isArray(state.testOrders)) {
        state.testOrders = loadTestOrdersFromStorage();
      }
      const exists = state.testOrders.some((o) => o.id === payload.id);
      if (!exists) {
        state.testOrders.unshift(payload);
      } else {
        const idx = state.testOrders.findIndex((o) => o.id === payload.id);
        if (idx >= 0) state.testOrders[idx] = payload;
      }
      if (Array.isArray(state.orders)) {
        const oIdx = state.orders.findIndex((o) => o.id === payload.id);
        if (oIdx >= 0) {
          state.orders[oIdx] = payload;
        } else {
          state.orders.unshift(payload);
        }
      }
      saveTestOrdersToStorage(state.testOrders);
    },
    deleteTestOrder(state, { payload: id }) {
      if (!Array.isArray(state.testOrders)) {
        state.testOrders = loadTestOrdersFromStorage();
      }
      state.testOrders = state.testOrders.filter((o) => o.id !== id);
      state.orders = state.orders.filter((o) => o.id !== id);
      saveTestOrdersToStorage(state.testOrders);
      savePendingToStorage(state.orders);
    },
    clearTestOrders(state) {
      state.testOrders = [];
      state.orders = state.orders.filter(
        (o) => !o.isTestOrder && !(typeof o.id === 'string' && o.id.startsWith('local-test-'))
      );
      saveTestOrdersToStorage(state.testOrders);
      savePendingToStorage(state.orders);
    },
    upsertOrder(state, { payload: o }) {
      if (!o || !o.id) return;
      const pendingIdx = state.orders.findIndex((x) => x.pending && x.number === o.number);

      if (pendingIdx >= 0) {
        state.orders[pendingIdx] = { ...state.orders[pendingIdx], ...o };
        savePendingToStorage(state.orders);
        return;
      }

      const i = state.orders.findIndex((x) => x.id === o.id);
      if (i >= 0) {
        state.orders[i] = { ...state.orders[i], ...o };
      } else {
        state.orders.unshift(o);
      }

      if (Array.isArray(state.testOrders)) {
        const tIdx = state.testOrders.findIndex((x) => x.id === o.id);
        if (tIdx >= 0) {
          state.testOrders[tIdx] = { ...state.testOrders[tIdx], ...o };
          saveTestOrdersToStorage(state.testOrders);
        }
      }

      savePendingToStorage(state.orders);
    },
    removeOrderById(state, { payload: id }) {
      state.orders = state.orders.filter((o) => o.id !== id);
      savePendingToStorage(state.orders);
    },
    clearOrders(state) {
      state.orders = [];
      state.status = 'idle';
      state.error = null;
      state.pagination = { ...initialState.pagination };
      savePendingToStorage(state.orders);
    },
    clearLastCreatedOrder(state) {
      state.lastCreatedOrder = null;
    },

    // --- Offline helpers ---
    addLocalOrder(state, { payload }) {
      const localOrder = {
        ...payload,
        pending: true,
      };
      state.orders.unshift(localOrder);
      state.lastCreatedOrder = localOrder;
      savePendingToStorage(state.orders);
    },
    markOrderSynced(state, { payload }) {
      const { localId, serverOrder } = payload;
      const idx = state.orders.findIndex((o) => o.id === localId);
      if (idx >= 0) {
        state.orders[idx] = { ...serverOrder, pending: false };
      } else {
        state.orders.unshift({ ...serverOrder, pending: false });
      }

      // Remover explícitamente de localStorage PENDING_KEY
      try {
        const stored = loadPendingFromStorage().filter((o) => o.id !== localId);
        localStorage.setItem(PENDING_KEY, JSON.stringify(stored));
      } catch (e) {}

      // Migrar estado de impresión (local -> server)
      try {
        syncOrderPrintStatus(localId, serverOrder.id);
        // Migrar estado oculto
        const hiddenKey = `order-hidden-${localId}`;
        const hiddenVal = localStorage.getItem(hiddenKey);
        if (hiddenVal !== null) {
          localStorage.setItem(`order-hidden-${serverOrder.id}`, hiddenVal);
          localStorage.removeItem(hiddenKey);
        }
      } catch (e) {
        console.warn('Error migrando localStorage keys', e);
      }
      savePendingToStorage(state.orders);
    },
  },
  extraReducers: (b) => {
    b.addCase(hydrateOrdersFromPocket.pending, (s) => {
      s.status = 'loading';
      s.error = null;
    });
    b.addCase(hydrateOrdersFromPocket.fulfilled, (s, { payload }) => {
      s.status = 'succeeded';
      resetOrdersIfCollectionChanged(s, payload.collection);
      const pendings = s.orders.filter((o) => o.pending);
      // Mantener pedidos pendientes de delivery cargados previamente
      const pendingDeliveries = s.orders.filter((o) => {
        const isRet = String(o?.direccion ?? '').trim().toLowerCase() === 'retiro';
        return !isRet && !o.copied;
      });
      const incoming = payload.items.map(pbToOrder);
      const incomingIds = new Set(incoming.map((o) => o.id));
      const preservedDeliveries = pendingDeliveries.filter((o) => !incomingIds.has(o.id));

      s.orders = [...pendings, ...incoming, ...preservedDeliveries];
      s.pagination = {
        page: payload.page,
        perPage: payload.perPage,
        totalItems: payload.totalItems,
        totalPages: payload.totalPages,
        hasMore: payload.page < payload.totalPages,
      };
      savePendingToStorage(s.orders);
    });
    b.addCase(hydrateOrdersFromPocket.rejected, (s, { payload }) => {
      s.status = 'failed';
      s.error = payload || 'Fallo al hidratar';
    });

    b.addCase(fetchTodayPendingOrders.fulfilled, (s, { payload }) => {
      if (!payload?.items) return;
      if (payload.collection !== getOrdersCollectionName()) return; // respuesta obsoleta
      resetOrdersIfCollectionChanged(s, payload.collection);
      const existingIds = new Set(s.orders.map((o) => o.id));
      payload.items.forEach((pOrder) => {
        if (!existingIds.has(pOrder.id)) {
          s.orders.push(pOrder);
          existingIds.add(pOrder.id);
        } else {
          const idx = s.orders.findIndex((o) => o.id === pOrder.id);
          if (idx >= 0) {
            s.orders[idx] = { ...s.orders[idx], ...pOrder };
          }
        }
      });
      savePendingToStorage(s.orders);
    });

    b.addCase(hydrateAllTodayOrders.pending, (s) => {
      s.status = 'loading';
      s.error = null;
    });
    b.addCase(hydrateAllTodayOrders.fulfilled, (s, { payload }) => {
      s.status = 'succeeded';
      resetOrdersIfCollectionChanged(s, payload.collection);
      const pendings = s.orders.filter((o) => o.pending);
      s.orders = [...pendings, ...payload.items.map(pbToOrder)];
      s.pagination = {
        page: payload.page,
        perPage: payload.perPage,
        totalItems: payload.totalItems,
        totalPages: payload.totalPages,
        hasMore: false,
      };
      savePendingToStorage(s.orders);
    });
    b.addCase(hydrateAllTodayOrders.rejected, (s, { payload }) => {
      s.status = 'failed';
      s.error = payload || 'Fallo al hidratar todos';
    });

    b.addCase(fetchMoreOrders.pending, (s) => {
      s.status = 'loadingMore';
    });
    b.addCase(fetchMoreOrders.fulfilled, (s, { payload }) => {
      s.status = 'succeeded';
      if (!payload) return;
      if (s.ordersCollection && payload.collection !== s.ordersCollection) return; // respuesta obsoleta
      const existingIds = new Set(s.orders.map((o) => o.id));
      const newItems = payload.items.map(pbToOrder).filter((o) => !existingIds.has(o.id));
      s.orders = [...s.orders, ...newItems];
      s.pagination = {
        page: payload.page,
        perPage: payload.perPage,
        totalItems: payload.totalItems,
        totalPages: payload.totalPages,
        hasMore: payload.page < payload.totalPages,
      };
      savePendingToStorage(s.orders);
    });
    b.addCase(fetchMoreOrders.rejected, (s, { payload }) => {
      s.status = 'failed';
      s.error = payload || 'Fallo al cargar más pedidos';
    });

    // ✅ CLAVE: status correcto + anti-duplicados
    b.addCase(addOrderOnBoth.pending, (s) => {
      s.status = 'loading';
      s.error = null;
      s.lastCreatedOrder = null;
    });
    b.addCase(addOrderOnBoth.fulfilled, (s, { payload }) => {
      s.status = 'succeeded';
      if (!payload) return;

      if (payload.isTestOrder) {
        if (!Array.isArray(s.testOrders)) {
          s.testOrders = loadTestOrdersFromStorage();
        }
        const exists = s.testOrders.some((o) => o.id === payload.id);
        if (!exists) {
          s.testOrders.unshift(payload);
        } else {
          const idx = s.testOrders.findIndex((o) => o.id === payload.id);
          if (idx >= 0) s.testOrders[idx] = payload;
        }
        saveTestOrdersToStorage(s.testOrders);
        s.lastCreatedOrder = payload;
        return;
      }

      // anti-duplicados (realtime + fulfilled)
      ordersSlice.caseReducers.upsertOrder(s, { payload });
      s.lastCreatedOrder = payload;
    });
    b.addCase(addOrderOnBoth.rejected, (s, { payload }) => {
      s.status = 'failed';
      s.error = payload || null;
    });

    b.addCase(removeOrderFromBoth.fulfilled, (s, { payload }) => {
      s.orders = s.orders.filter((o) => o.id !== payload.id);
      if (!Array.isArray(s.testOrders)) {
        s.testOrders = loadTestOrdersFromStorage();
      }
      s.testOrders = s.testOrders.filter((o) => o.id !== payload.id);
      savePendingToStorage(s.orders);
      saveTestOrdersToStorage(s.testOrders);
    });
    b.addCase(removeOrderFromBoth.rejected, (s, { payload }) => {
      s.error = payload || 'Fallo al borrar';
    });

    b.addCase(updateOrderPayment.fulfilled, (s, { payload }) => {
      s.status = 'succeeded';
      const idx = s.orders.findIndex((o) => o.id === payload.id);
      if (idx >= 0) {
        s.orders[idx] = { ...payload };
      }
      savePendingToStorage(s.orders);
    });

    b.addCase(updateOrderProgress.fulfilled, (s, { payload }) => {
      if (!payload?.id) return;
      ordersSlice.caseReducers.upsertOrder(s, { payload });
    });

    b.addCase(syncPendingOrders.fulfilled, () => {
      // no-op (markOrderSynced ya actualiza)
    });

    b.addCase(fetchTotalOrdersCount.fulfilled, (s, { payload }) => {
      s.totalOrdersCount = payload;
    });
  },
});

export const {
  addTestOrder,
  deleteTestOrder,
  clearTestOrders,
  upsertOrder,
  removeOrderById,
  clearOrders,
  addLocalOrder,
  markOrderSynced,
  clearLastCreatedOrder,
} = ordersSlice.actions;

export { ordersSlice };
export default ordersSlice.reducer;
