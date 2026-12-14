import {
  mapBasketProducts,
  MAX_BASKET_PRODUCTS,
  TRUNCATED_ITEMS_UPC,
} from '../../../../../src/ee-air/atomic-operations/wallet-transaction-entity/common';
import {Logger} from '../../../../../src/logger';
import {ProductAttributes} from '../../../../../src/types';

function makeLogger() {
  return {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  } as unknown as Logger;
}

function makeItems(
  count: number,
  overrides: Partial<ProductAttributes> = {},
): ProductAttributes[] {
  return Array.from({length: count}, (_, i) => ({
    upc: `${i}`,
    description: `item ${i}`,
    itemUnitCost: 100,
    totalUnitCostAfterDiscount: 90,
    totalUnitCost: 100,
    itemUnitCount: 1,
    ...overrides,
  }));
}

describe('mapBasketProducts', () => {
  it('maps every item unchanged when under the cap', () => {
    const logger = makeLogger();

    const result = mapBasketProducts(makeItems(5), logger);

    expect(result).toEqual(makeItems(5));
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('maps every item unchanged when exactly at the cap', () => {
    const logger = makeLogger();

    const result = mapBasketProducts(makeItems(MAX_BASKET_PRODUCTS), logger);

    expect(result).toHaveLength(MAX_BASKET_PRODUCTS);
    expect(result.some(p => p.upc === TRUNCATED_ITEMS_UPC)).toBe(false);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('only copies the known product fields', () => {
    const [mapped] = mapBasketProducts([
      {...makeItems(1)[0], salesKey: 'SALE', contributionResults: []} as never,
    ]);

    expect(Object.keys(mapped).sort()).toEqual([
      'description',
      'itemUnitCost',
      'itemUnitCount',
      'totalUnitCost',
      'totalUnitCostAfterDiscount',
      'upc',
    ]);
  });

  it('keeps the list at the cap, ending in a summary row of the omitted items', () => {
    const logger = makeLogger();
    const contents = makeItems(79);

    const result = mapBasketProducts(contents, logger, {
      transactionReference: 'R-TEST',
    });

    expect(result).toHaveLength(MAX_BASKET_PRODUCTS);
    expect(result.slice(0, MAX_BASKET_PRODUCTS - 1)).toEqual(
      contents.slice(0, MAX_BASKET_PRODUCTS - 1),
    );
    // 79 items, 49 kept => 30 omitted at 100 (90 after discount) each
    expect(result[MAX_BASKET_PRODUCTS - 1]).toEqual({
      upc: TRUNCATED_ITEMS_UPC,
      description: '+30 more items (not itemised)',
      // quantity is the number of items replaced, at their average price
      itemUnitCost: 100,
      totalUnitCostAfterDiscount: 2700,
      totalUnitCost: 3000,
      itemUnitCount: 30,
      omittedItemCount: 30,
    });
  });

  it('logs at info level with the omitted count and value', () => {
    const logger = makeLogger();

    mapBasketProducts(makeItems(79), logger, {transactionReference: 'R-TEST'});

    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionReference: 'R-TEST',
        basketSize: 79,
        cap: MAX_BASKET_PRODUCTS,
        omittedItems: 30,
        omittedValue: 3000,
      }),
      expect.stringContaining('summarised'),
    );
  });

  it('keeps summed price x quantity, and summed quantity, equal to the real basket', () => {
    const contents = makeItems(79);

    const result = mapBasketProducts(contents);

    const total = (items: ProductAttributes[]) =>
      items.reduce((sum, p) => sum + p.itemUnitCost * p.itemUnitCount, 0);
    expect(total(result)).toEqual(total(contents));
    expect(result.reduce((sum, p) => sum + p.itemUnitCount, 0)).toEqual(
      contents.reduce((sum, p) => sum + p.itemUnitCount, 0),
    );
  });

  it('falls back to unit cost x count when items carry no totalUnitCost (as in real POS data)', () => {
    const contents = makeItems(60, {
      totalUnitCost: undefined as never,
      totalUnitCostAfterDiscount: undefined as never,
      itemUnitCost: 50,
      itemUnitCount: 2,
    });

    const summary = mapBasketProducts(contents)[MAX_BASKET_PRODUCTS - 1];

    // 11 omitted x (50 x 2)
    expect(summary.omittedItemCount).toBe(11);
    expect(summary.itemUnitCount).toBe(11);
    expect(summary.itemUnitCost).toBe(100);
    expect(summary.totalUnitCost).toBe(1100);
    expect(summary.totalUnitCostAfterDiscount).toBe(1100);
  });

  it('works without a logger (logger is optional)', () => {
    expect(mapBasketProducts(makeItems(79))).toHaveLength(MAX_BASKET_PRODUCTS);
  });
});
