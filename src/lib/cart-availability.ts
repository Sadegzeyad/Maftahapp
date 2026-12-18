import type { CartItem } from "./cart";

export type StockProduct = { id: string; stock: number; status: boolean };
export type StockOption = { id: string; product_id: string; name: string; stock: number; is_available: boolean };

export type CartItemStockStatus = {
  status: "ok" | "low" | "exceeds" | "unavailable";
  maxAvailable: number;
  message?: string | undefined;
};

/** فحص حالة المخزون لكل عنصر في السلة على حدة لإظهار تنبيه دقيق وزر تعديل فوري */
export function inspectCartItemAvailability(
  items: CartItem[],
  products: StockProduct[],
  options: StockOption[],
): Map<string, CartItemStockStatus> {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const optionMap = new Map(options.map((p) => [p.id, p]));
  const demand = new Map<string, number>();

  for (const item of items) {
    for (const id of new Set(
      [item.id, item.colorValueId, item.sizeValueId].filter((id): id is string => Boolean(id)),
    )) {
      demand.set(id, (demand.get(id) ?? 0) + item.quantity);
    }
  }

  const out = new Map<string, CartItemStockStatus>();

  for (const item of items) {
    const product = productMap.get(item.id);
    if (!product || !product.status || product.stock <= 0) {
      out.set(item.key, {
        status: "unavailable",
        maxAvailable: 0,
        message: "المنتج غير متوفر حالياً في المخزون",
      });
      continue;
    }

    let limit = product.stock;
    let optionIssueLabel: string | null = null;
    let optionUnavailable = false;

    for (const [id, kind, label] of [
      [item.colorValueId, "اللون", item.color],
      [item.sizeValueId, "المقاس", item.size],
    ] as const) {
      if (!id) continue;
      const option = optionMap.get(id);
      if (!option || option.product_id !== item.id || !option.is_available || option.stock <= 0) {
        optionUnavailable = true;
        optionIssueLabel = `${kind} (${option?.name ?? label ?? "المحدد"}) غير متوفر حالياً`;
        limit = 0;
        break;
      }
      if (option.stock < limit) {
        limit = option.stock;
        optionIssueLabel = `${kind} (${option.name})`;
      }
    }

    if (optionUnavailable || limit <= 0) {
      out.set(item.key, {
        status: "unavailable",
        maxAvailable: 0,
        message: optionIssueLabel ?? "الخيار المحدد غير متوفر حالياً",
      });
      continue;
    }

    const totalDemandForProduct = demand.get(item.id) ?? item.quantity;
    const totalDemandForColor = item.colorValueId ? (demand.get(item.colorValueId) ?? item.quantity) : 0;
    const totalDemandForSize = item.sizeValueId ? (demand.get(item.sizeValueId) ?? item.quantity) : 0;

    const productExceeds = totalDemandForProduct > product.stock;
    const colorOpt = item.colorValueId ? optionMap.get(item.colorValueId) : undefined;
    const sizeOpt = item.sizeValueId ? optionMap.get(item.sizeValueId) : undefined;
    const colorExceeds = Boolean(colorOpt && totalDemandForColor > colorOpt.stock);
    const sizeExceeds = Boolean(sizeOpt && totalDemandForSize > sizeOpt.stock);

    if (item.quantity > limit || productExceeds || colorExceeds || sizeExceeds) {
      out.set(item.key, {
        status: "exceeds",
        maxAvailable: limit,
        message: `المتوفر حالياً ${limit} فقط`,
      });
      continue;
    }

    if (limit <= 5) {
      out.set(item.key, {
        status: "low",
        maxAvailable: limit,
        message: `متبقي ${limit} قطع فقط`,
      });
      continue;
    }

    out.set(item.key, {
      status: "ok",
      maxAvailable: limit,
    });
  }

  return out;
}

export function cartAvailabilityIssues(items: CartItem[], products: StockProduct[], options: StockOption[]) {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const optionMap = new Map(options.map((p) => [p.id, p]));
  const demand = new Map<string, number>();
  for (const item of items) {
    for (const id of new Set([item.id, item.colorValueId, item.sizeValueId].filter((id): id is string => Boolean(id)))) {
      demand.set(id, (demand.get(id) ?? 0) + item.quantity);
    }
  }
  const issues: string[] = [];
  for (const item of items) {
    const product = productMap.get(item.id);
    if (!product || !product.status || product.stock < (demand.get(item.id) ?? 0)) issues.push(`${item.name}: الكمية غير متوفرة`);
    for (const [id, kind, label] of [[item.colorValueId, "اللون", item.color], [item.sizeValueId, "المقاس", item.size]]) {
      if (!id) continue;
      const option = optionMap.get(id);
      if (!option || option.product_id !== item.id || !option.is_available || option.stock < (demand.get(id) ?? 0)) {
        issues.push(`${item.name} — ${kind}: ${option?.name ?? label ?? "الخيار المحدد"} غير متوفر بالكمية المطلوبة`);
      }
    }
  }
  return [...new Set(issues)];
}