import {Logger} from '../../../logger';
import {
  WalletTransactionEntity,
  StoreLocationAttributes,
  ProductAttributes,
} from '../../../types';

// An itemized POS basket has no inherent upper bound, so one unusually large
// basket can make a single event's mapped payload oversized on its own (Braze
// rejects /users/track bodies over 4MB), independent of any cross-user
// batching. The list sent downstream never exceeds this many entries,
// including the trailing summary row. See EESD-41.
export const MAX_BASKET_PRODUCTS = 50;

// Stable identifier of the summary row, so consumers can recognise (or
// exclude) it without parsing the description.
export const TRUNCATED_ITEMS_UPC = 'ee_truncated_items';

const finite = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const round = (value: number): number => Math.round(value * 100) / 100;

function mapProduct(product: ProductAttributes): ProductAttributes {
  return {
    upc: product.upc,
    description: product.description,
    itemUnitCost: product.itemUnitCost,
    totalUnitCostAfterDiscount: product.totalUnitCostAfterDiscount,
    totalUnitCost: product.totalUnitCost,
    itemUnitCount: product.itemUnitCount,
  };
}

// One synthetic line standing in for the omitted items: quantity is the
// number of items it replaces, at their average price, so summing quantity
// gives the item count of the basket and summing price x quantity still
// gives its value. The exact combined value is in totalUnitCost. Real
// baskets don't always carry totalUnitCost, so fall back to unit cost x
// count.
function summariseOmittedProducts(
  omitted: ProductAttributes[],
): ProductAttributes {
  let listValue = 0;
  let valueAfterDiscount = 0;
  for (const product of omitted) {
    const lineValue =
      finite(product.totalUnitCost) ??
      (finite(product.itemUnitCost) ?? 0) *
        (finite(product.itemUnitCount) ?? 1);
    listValue += lineValue;
    valueAfterDiscount +=
      finite(product.totalUnitCostAfterDiscount) ?? lineValue;
  }
  return {
    upc: TRUNCATED_ITEMS_UPC,
    description: `+${omitted.length} more items (not itemised)`,
    itemUnitCost: round(listValue / omitted.length),
    totalUnitCostAfterDiscount: round(valueAfterDiscount),
    totalUnitCost: round(listValue),
    itemUnitCount: omitted.length,
    omittedItemCount: omitted.length,
  };
}

export function mapBasketProducts(
  contents: ProductAttributes[],
  logger?: Logger,
  context?: Record<string, unknown>,
): ProductAttributes[] {
  if (contents.length <= MAX_BASKET_PRODUCTS) {
    return contents.map(mapProduct);
  }
  const kept = contents.slice(0, MAX_BASKET_PRODUCTS - 1);
  const omitted = contents.slice(MAX_BASKET_PRODUCTS - 1);
  const summary = summariseOmittedProducts(omitted);
  logger?.info(
    {
      ...context,
      basketSize: contents.length,
      cap: MAX_BASKET_PRODUCTS,
      omittedItems: omitted.length,
      omittedValue: summary.totalUnitCost,
    },
    'Basket contents exceed the product cap; the omitted items were summarised in a single trailing product row',
  );
  return [...kept.map(mapProduct), summary];
}

export function getStoreLocationAttributes(
  entity: WalletTransactionEntity,
): StoreLocationAttributes | undefined {
  if (
    (entity.objectValue.location?.storeId !== undefined &&
      entity.objectValue.location?.storeId !== null) ||
    (entity.objectValue.location?.storeParentId !== undefined &&
      entity.objectValue.location?.storeParentId !== null)
  ) {
    return {
      storeId: entity.objectValue.location.storeId ?? null,
      storeParentId: entity.objectValue.location.storeParentId ?? null,
    };
  } else {
    return undefined;
  }
}
