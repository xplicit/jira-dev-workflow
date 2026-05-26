import test from "node:test";
import assert from "node:assert/strict";

import { getImageDimensionsFromBuffer } from "../src/image-dimensions";

test("getImageDimensionsFromBuffer reads PNG dimensions", () => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAADElEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==",
    "base64",
  );

  assert.deepEqual(getImageDimensionsFromBuffer(png), { width: 1, height: 2 });
});
