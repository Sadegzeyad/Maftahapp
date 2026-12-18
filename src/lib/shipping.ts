/** قاعدة الشحن المجاني: مجاني إذا كان العرض المؤقت سارياً أو الصافي بعد الخصم بلغ العتبة. */
export const DEFAULT_FREE_SHIPPING_THRESHOLD = 50000;
export function isFreeShipping(opts: { subtotal: number; discount: number; threshold: number; freeUntilMs: number; nowMs: number }): boolean {
  return opts.freeUntilMs > opts.nowMs || opts.subtotal - opts.discount >= opts.threshold;
}
export const RECEIPT_PREFIX = "order-receipts/receipts/";
export function isValidReceiptPath(p: string | null | undefined): boolean {
  return !p || (p.startsWith(RECEIPT_PREFIX) && !p.includes(".."));
}
