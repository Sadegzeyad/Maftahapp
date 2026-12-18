import { strict as assert } from "node:assert";
import { galleryImages, getOptimizedImageUrl, imageCandidates, MASTER_IMAGE_OPTIONS, IMAGE_PATH_CACHE_TTL, needsProductImages, isAllowedStoreImage } from "../src/lib/image-pipeline";

assert.equal(MASTER_IMAGE_OPTIONS.maxSize, 1000);
assert.equal(MASTER_IMAGE_OPTIONS.quality, 0.82);
assert.equal(IMAGE_PATH_CACHE_TTL, 15_000);
const raw = "https://storage.example/storage/v1/object/public/store-images/products/a.webp";
const legacyRender = "https://storage.example/storage/v1/render/image/public/store-media/categories/c.webp?width=300&quality=75&resize=contain";
assert.equal(getOptimizedImageUrl(raw, 300), raw);
assert.equal(
  getOptimizedImageUrl(legacyRender, 300, false),
  "https://storage.example/storage/v1/object/public/store-media/categories/c.webp",
);
assert.match(getOptimizedImageUrl(raw, 300, true), /\/render\/image\/public\/.*width=600&quality=80/);
assert.match(getOptimizedImageUrl(raw, 300, true), /resize=contain/);
assert.deepEqual(galleryImages(["products/a.webp"], []), ["products/a.webp"]);
assert.deepEqual(galleryImages(["products/a.webp"], undefined), ["products/a.webp"]);
assert.deepEqual(galleryImages(["products/a.webp"], [null, " "]), ["products/a.webp"]);
assert.deepEqual(galleryImages(["products/a.webp"], ["products/color.webp"]), ["products/color.webp"]);
assert.deepEqual(galleryImages(undefined, undefined), []);
assert.deepEqual(imageCandidates(raw, raw, "thumb", "category", "logo"), [raw, "thumb", "category", "logo"]);
assert.equal(needsProductImages([]), true);
assert.equal(needsProductImages([null, " "]), true);
assert.equal(needsProductImages(["products/thumbs/a.webp"]), false);
assert.equal(isAllowedStoreImage("products/thumbs/a.webp", new Set(["products/thumbs/a.webp"])), true);
assert.equal(isAllowedStoreImage("products/thumbs/a.webp", new Set(["products/a.webp"])), true);
assert.equal(isAllowedStoreImage("products/thumbs/private.webp", new Set(["products/a.webp"])), false);
assert.equal(isAllowedStoreImage("receipts/private.webp", new Set(["products/a.webp"])), false);
console.log("Image pipeline checks passed");