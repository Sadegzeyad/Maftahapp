export function decodeReceipt(dataUrl: string) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match?.[1] || !match[2]) throw new Error("صيغة الصورة غير مدعومة");
  const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
  if (bytes.length > 5 * 1024 * 1024) throw new Error("حجم الصورة كبير جداً (الحد 5MB)");
  const mime = match[1];
  const valid = mime === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : mime === "image/png" ? [137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v)
    : String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
  if (!valid) throw new Error("محتوى الصورة غير صالح");
  return { bytes, contentType: mime, ext: mime === "image/jpeg" ? "jpg" : mime.slice(6) };
}