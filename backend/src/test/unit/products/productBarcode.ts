import assert from "node:assert/strict";
import { buildEan13, ean13CheckDigit } from "../../../utils/productBarcode.js";

assert.equal(ean13CheckDigit("890126201001"), "6");
assert.equal(buildEan13("890126201001"), "8901262010016");
assert.equal(ean13CheckDigit("890126201002"), "3");
assert.equal(buildEan13("890126201002"), "8901262010023");

console.log("productBarcode unit checks passed");
