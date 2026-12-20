import { getSmoothieFlavor } from '../components/Orders/baristaRecipesData';

const normalizeKey = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

function getProductFamily(item) {
  const name = normalizeKey(item.name);
  const category = normalizeKey(item.category);

  if (name.includes('smoothie') || category.includes('smoothie')) return 'Smoothie';
  if (name.includes('milkshake') || name.includes('batido')) return 'Milkshake';
  if (name.includes('frappe') || category.includes('frappe')) return 'Frappé';
  if (name.includes('paleta') || category.includes('paleta')) return 'Paletas';
  return '';
}

function getFlavor(item, family) {
  if (family === 'Smoothie') {
    const flavor = getSmoothieFlavor(item);
    if (flavor) return flavor;
  }

  const explicitFlavor = [
    item.sabor,
    item.flavor,
    item.variedad,
    item.variety,
    item.smoothieFlavor,
  ].find((value) => typeof value === 'string' && value.trim());
  if (explicitFlavor) return explicitFlavor.trim();

  if (Array.isArray(item.sabores)) {
    const flavors = item.sabores
      .map((value) => (typeof value === 'string' ? value : value?.label || value?.name || ''))
      .filter(Boolean);
    if (flavors.length) return flavors.join(' + ');
  }

  const details = `${item.listdetalle || ''} ${item.note || ''}`;
  const flavorMatch = details.match(/(?:sabor|gusto):\s*([^·,|]+)/i);
  if (flavorMatch) return flavorMatch[1].trim();

  const familyPattern =
    family === 'Frappé' ? 'frapp[eé]' : family === 'Paletas' ? 'paletas?' : family.toLowerCase();
  return String(item.name || '')
    .replace(new RegExp(`^${familyPattern}\\s*[-:]?\\s*`, 'i'), '')
    .trim();
}

export function aggregateDailyStatsProducts(items) {
  const products = new Map();

  items.forEach((item) => {
    const family = getProductFamily(item);
    const qty = Number(item.qty || item.quantity || 1) || 1;

    if (family) {
      if (!products.has(`family:${family}`)) {
        products.set(`family:${family}`, {
          name: family,
          qty: 0,
          grouped: true,
          flavors: new Map(),
        });
      }

      const product = products.get(`family:${family}`);
      const flavorName = getFlavor(item, family) || 'Sin sabor especificado';
      const flavorKey = normalizeKey(flavorName);
      if (!product.flavors.has(flavorKey)) {
        product.flavors.set(flavorKey, { name: flavorName, qty: 0 });
      }

      product.qty += qty;
      product.flavors.get(flavorKey).qty += qty;
      return;
    }

    const name = String(item.name || 'Producto').trim();
    const size = item.size || item.medida || '';
    const extras = Array.isArray(item.extras) ? item.extras : [];
    const key = `${name}__${size}__${extras.slice().sort().join('|')}`;
    if (!products.has(key)) {
      products.set(key, { name, size, extras, qty: 0 });
    }
    products.get(key).qty += qty;
  });

  return Array.from(products.values())
    .map((product) => {
      if (product.grouped) {
        return {
          ...product,
          flavors: Array.from(product.flavors.values()).sort((a, b) => b.qty - a.qty),
        };
      }
      return product;
    })
    .sort((a, b) => b.qty - a.qty);
}
