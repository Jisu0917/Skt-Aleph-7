import test from "node:test";
import assert from "node:assert/strict";
import { statistics } from "../lib/observe.mjs";
test("Missing dates, invalid counts and explicit zero", () => {
  for (const xs of [
    [0, 0],
    [0, -1, 1, 1, 1],
    [1, 1, 1, null, 0],
    [1, 1, 1, 1, 1, 1],
  ])
    assert.equal(statistics(xs), null);
  assert.deepEqual(statistics([1, 2, 0, 1, 1]), {
    total: 5,
    average: 1,
    before: 1.5,
    after: 0.7,
    delta: -0.8,
  });
});
