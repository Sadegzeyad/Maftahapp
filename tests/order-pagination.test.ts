import { strict as assert } from "node:assert";
import { DEFAULT_PAGE_SIZE, getPageRange } from "../src/lib/admin/pagination";
assert.equal(DEFAULT_PAGE_SIZE, 50);
assert.deepEqual(getPageRange(0, 50), { from: 0, to: 49 });
assert.deepEqual(getPageRange(1, 50), { from: 50, to: 99 });
console.log("Order pagination: 3 checks passed");