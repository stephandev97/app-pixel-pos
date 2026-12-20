function printKey(id) {
  return `order-printed-${id}`;
}

function syncedIdKey(id) {
  return `order-print-synced-id-${id}`;
}

export function wasOrderPrinted(id) {
  if (id == null) return false;
  const syncedId = localStorage.getItem(syncedIdKey(id)) ?? id;
  return localStorage.getItem(printKey(syncedId)) === 'true';
}

export function markOrderPrinted(id) {
  if (id == null) return;
  const syncedId = localStorage.getItem(syncedIdKey(id)) ?? id;
  localStorage.setItem(printKey(syncedId), 'true');
}

export function syncOrderPrintStatus(localId, serverId) {
  if (localId === serverId) return;
  if (localStorage.getItem(printKey(localId)) === 'true') {
    markOrderPrinted(serverId);
    localStorage.removeItem(printKey(localId));
  }
  // A print started offline can finish after the order has synced.
  localStorage.setItem(syncedIdKey(localId), serverId);
}
