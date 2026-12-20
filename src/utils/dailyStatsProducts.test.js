import { aggregateDailyStatsProducts } from './dailyStatsProducts';

describe('aggregateDailyStatsProducts', () => {
  test('groups milkshakes by product and aggregates quantities by selected flavor', () => {
    const result = aggregateDailyStatsProducts([
      { name: 'Milkshake', sabor: 'Chocolate', size: '12oz', qty: 2 },
      { name: 'Milkshake', sabores: ['Chocolate'], size: '16oz', qty: 1 },
      { name: 'Milkshake', sabor: 'Vainilla', qty: 1 },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      name: 'Milkshake',
      qty: 4,
      grouped: true,
      flavors: [
        { name: 'Chocolate', qty: 3 },
        { name: 'Vainilla', qty: 1 },
      ],
    });
  });

  test('groups smoothies, frappes, and paletas separately using their flavor names', () => {
    const result = aggregateDailyStatsProducts([
      { name: 'Smoothie Mango-Maracuyá', smoothieFlavor: 'Mango-Maracuyá', qty: 2 },
      { name: 'Frappé Oreo', qty: 1 },
      { name: 'Paleta Clásica', category: 'Paletas', qty: 3 },
    ]);

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Smoothie',
          qty: 2,
          flavors: [expect.objectContaining({ name: 'Mango-Maracuyá', qty: 2 })],
        }),
        expect.objectContaining({
          name: 'Frappé',
          qty: 1,
          flavors: [expect.objectContaining({ name: 'Oreo', qty: 1 })],
        }),
        expect.objectContaining({
          name: 'Paletas',
          qty: 3,
          flavors: [expect.objectContaining({ name: 'Clásica', qty: 3 })],
        }),
      ])
    );
  });

  test('leaves other products separate', () => {
    const result = aggregateDailyStatsProducts([
      { name: 'Café', size: '12oz', extras: [], qty: 1 },
      { name: 'Café', size: '16oz', extras: [], qty: 2 },
    ]);

    expect(result).toHaveLength(2);
    expect(result.map((product) => product.qty)).toEqual([2, 1]);
  });
});
