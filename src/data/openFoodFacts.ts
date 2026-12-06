import type { Food } from '../types';

/**
 * Open Food Facts: free, crowd-sourced product database (https://world.openfoodfacts.org).
 * Only the barcode or search words are sent; results are stored locally once used.
 */
const BASE = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,generic_name,brands,nutriments,serving_quantity';

interface OffProduct {
  code?: string;
  product_name?: string;
  generic_name?: string;
  brands?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Map an Open Food Facts product to a Food; null if it has no usable name or energy value. */
export function mapProduct(p: OffProduct): Food | null {
  const n = p.nutriments ?? {};
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== undefined ? num(n['energy_100g'])! / 4.184 : undefined);
  const name = (p.product_name || p.generic_name || '').trim();
  if (kcal === undefined || !name || !p.code) return null;
  const serving = num(p.serving_quantity);
  return {
    id: `off-${p.code}`,
    name,
    brand: p.brands?.split(',')[0]?.trim() || undefined,
    barcode: p.code,
    per100: {
      kcal: Math.round(kcal),
      protein: r1(num(n['proteins_100g']) ?? 0),
      carbs: r1(num(n['carbohydrates_100g']) ?? 0),
      fat: r1(num(n['fat_100g']) ?? 0),
    },
    servingG: serving && serving > 0 ? serving : undefined,
    source: 'off',
    useCount: 0,
  };
}

export class OffError extends Error {}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new OffError('No connection to Open Food Facts. Check your internet connection.');
  }
  if (res.status === 429) throw new OffError('Too many searches. Wait a minute and try again.');
  if (res.status === 404) return null;
  if (!res.ok) throw new OffError(`Open Food Facts error (${res.status}).`);
  return res.json();
}

/** Look up a product by barcode. Null if unknown or without nutrition data. */
export async function lookupBarcode(code: string, signal?: AbortSignal): Promise<Food | null> {
  const clean = code.replace(/\D/g, '');
  if (!clean) return null;
  const data = (await getJson(`${BASE}/api/v2/product/${clean}.json?fields=${FIELDS}`, signal)) as { status?: number; product?: OffProduct } | null;
  if (!data || data.status !== 1 || !data.product) return null;
  return mapProduct({ ...data.product, code: data.product.code || clean });
}

/** Full-text product search. Open Food Facts allows about 10 searches per minute, so call it on submit only. */
export async function searchProducts(query: string, signal?: AbortSignal): Promise<Food[]> {
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({ search_terms: q, search_simple: '1', action: 'process', json: '1', page_size: '25', fields: FIELDS });
  const data = (await getJson(`${BASE}/cgi/search.pl?${params}`, signal)) as { products?: OffProduct[] } | null;
  const seen = new Set<string>();
  return (data?.products ?? [])
    .map(mapProduct)
    .filter((f): f is Food => f !== null && !seen.has(f.id) && !!seen.add(f.id));
}
