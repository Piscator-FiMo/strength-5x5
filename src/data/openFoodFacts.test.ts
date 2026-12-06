import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookupBarcode, mapProduct, OffError, searchProducts } from './openFoodFacts';

const product = {
  code: '4006040000000',
  product_name: 'Haferflocken',
  brands: 'Kölln, Peter Kölln',
  serving_quantity: '40',
  nutriments: { 'energy-kcal_100g': 372, proteins_100g: 13.5, carbohydrates_100g: 58.7, fat_100g: 7.04 },
};

function mockFetch(body: unknown, status = 200) {
  const fn = vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('Open Food Facts', () => {
  it('maps a product to a food per 100 g', () => {
    expect(mapProduct(product)).toEqual({
      id: 'off-4006040000000',
      name: 'Haferflocken',
      brand: 'Kölln',
      barcode: '4006040000000',
      per100: { kcal: 372, protein: 13.5, carbs: 58.7, fat: 7 },
      servingG: 40,
      source: 'off',
      useCount: 0,
    });
  });

  it('falls back to kJ and skips products without energy or name', () => {
    expect(mapProduct({ ...product, nutriments: { energy_100g: 1000 } })!.per100.kcal).toBe(239);
    expect(mapProduct({ ...product, nutriments: {} })).toBeNull();
    expect(mapProduct({ ...product, product_name: '' })).toBeNull();
  });

  it('looks up a barcode', async () => {
    const f = mockFetch({ status: 1, product });
    expect((await lookupBarcode(' 4006040000000 '))!.name).toBe('Haferflocken');
    expect(String(f.mock.calls[0][0])).toContain('/api/v2/product/4006040000000.json');
    mockFetch({ status: 0 });
    expect(await lookupBarcode('123')).toBeNull();
    mockFetch({}, 404);
    expect(await lookupBarcode('123')).toBeNull();
  });

  it('searches and drops unusable results', async () => {
    mockFetch({ products: [product, { ...product, code: '2', nutriments: {} }, product] });
    expect((await searchProducts('hafer')).map((p) => p.id)).toEqual(['off-4006040000000']);
  });

  it('reports rate limits and network errors clearly', async () => {
    mockFetch({}, 429);
    await expect(searchProducts('x')).rejects.toThrow(/Too many/);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(lookupBarcode('1')).rejects.toBeInstanceOf(OffError);
  });
});
