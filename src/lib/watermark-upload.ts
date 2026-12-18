/** Validate PNG bytes without changing the file. */
export function validateWatermarkPng(bytes: Uint8Array): void {
  if (bytes.length > 2 * 1024 * 1024) throw new Error("الحد الأقصى للشعار 2 ميجابايت");
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 24 || signature.some((v, i) => bytes[i] !== v)) throw new Error("اختر صورة PNG سليمة");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(16) > 2048 || view.getUint32(20) > 2048) throw new Error("أبعاد الشعار لا تتجاوز 2048 بكسل");
}
