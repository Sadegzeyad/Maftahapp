import { strict as assert } from "node:assert";
import { decodeReceipt } from "../src/lib/receipt-validation";
assert.throws(() => decodeReceipt("data:image/svg+xml;base64,PHN2Zz4="));
assert.throws(() => decodeReceipt("data:image/png;base64,YWJjZA=="));
assert.equal(decodeReceipt("data:image/png;base64,iVBORw0KGgo=").ext, "png");
assert.throws(() => decodeReceipt(`data:image/jpeg;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64")}`), /5MB/);
console.log("Receipt type and size validation: 4 checks passed");