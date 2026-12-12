import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_COORDINATE,
  arrayOf,
  coordinate,
  nullable,
  number,
  object,
  optional,
  optionValue,
  point,
  pointsOf,
  roughOptions,
  roughOptionsOf,
  string,
  validate,
} from "../src/lib/validate.ts";

test("numbers must be finite and in range", () => {
  assert.equal(validate(3, number(0, 5)), null);
  assert.match(validate(6, number(0, 5))!, /data must be a number between 0 and 5/);
  for (const bad of [NaN, Infinity, "3", null, undefined]) {
    assert.notEqual(validate(bad, number()), null, String(bad));
  }
});

test("coordinates are bounded so a shape cannot be absurdly large", () => {
  assert.equal(validate(-MAX_COORDINATE, coordinate), null);
  assert.notEqual(validate(MAX_COORDINATE + 1, coordinate), null);
});

test("strings have a maximum length", () => {
  assert.equal(validate("abc", string(3)), null);
  assert.notEqual(validate("abcd", string(3)), null);
  assert.notEqual(validate(3, string()), null);
});

test("optional and nullable accept what they say", () => {
  assert.equal(validate(undefined, optional(number())), null);
  assert.notEqual(validate(null, optional(number())), null);
  assert.equal(validate(null, nullable(number())), null);
  assert.notEqual(validate(undefined, nullable(number())), null);
});

test("arrays check their length and every entry, naming the bad one", () => {
  assert.equal(validate([{ x: 1, y: 2 }], arrayOf(point, 2)), null);
  assert.match(
    validate([{ x: 1, y: 2 }, { x: "1", y: 2 }], arrayOf(point, 2))!,
    /^data\[1\]\.x must be a number/
  );
  assert.match(validate([1, 2, 3], arrayOf(number(), 2))!, /at most 2 entries/);
  assert.notEqual(validate({ length: 1 }, arrayOf(number(), 2)), null);
});

test("arrays can require a minimum length", () => {
  const path = arrayOf(point, 10, 1);
  assert.match(validate([], path)!, /^data must have at least 1 entries/);
  assert.equal(validate([{ x: 0, y: 0 }], path), null);
});

test("objects check their listed fields and keep the others", () => {
  const shape = object({ x: coordinate });
  assert.equal(validate({ x: 1, extra: "kept" }, shape), null);
  assert.match(validate({}, shape)!, /^data\.x must be a number/);
  for (const bad of [null, [], "x", 1]) {
    assert.notEqual(validate(bad, shape), null, JSON.stringify(bad));
  }
});

test("unlisted fields named like Object methods are still checked", () => {
  const shape = object({ x: coordinate }, optionValue);
  assert.equal(validate({ x: 1, dash: [1, 2] }, shape), null);
  const inherited = ["toString", "constructor", "hasOwnProperty", "__proto__"];
  for (const key of inherited) {
    // JSON.parse makes even `__proto__` an own key, as a peer's data would.
    const data = JSON.parse(`{"x": 1, "${key}": {"deep": {"deeper": 1}}}`);
    assert.notEqual(validate(data, shape), null, key);
  }
});

test("shapes keep only the Rough.js options that are checked", () => {
  const options = {
    stroke: "#000000",
    strokeWidth: 2,
    seed: 42,
    strokeLineDash: [0.01, 0.01],
    fillLineDash: [0.01, 0.01],
    fixedDecimalPlaceDigits: 101,
    extra: "dropped",
  };
  assert.equal(validate(options, roughOptions), null);
  assert.deepEqual(roughOptionsOf(options), {
    stroke: "#000000",
    strokeWidth: 2,
    seed: 42,
  });
});

test("points keep only their coordinates", () => {
  const deep = { a: { b: { c: 1 } } };
  const path = [{ x: 1, y: 2, deep }, { x: 3, y: 4 }];
  const copy = pointsOf(path);
  assert.deepEqual(copy, [{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  assert.notEqual(copy[1], path[1]);
});

test("Rough.js options accept what the tools produce", () => {
  const fromTools = [
    { stroke: "#000000", strokeWidth: 1 },
    { stroke: "#e03131", strokeWidth: 50, fill: "#ffc9c9", fillStyle: "hachure" },
    { strokeWidth: 2, seed: 42, disableMultiStroke: true, strokeLineDash: [5, 5] },
    { hachureGap: -1, fillWeight: -1 },
    {},
  ];
  for (const options of fromTools) {
    assert.equal(validate(options, roughOptions), null, JSON.stringify(options));
  }
});

test("Rough.js options refuse values that would make drawing absurd", () => {
  const bad = [
    { strokeWidth: 1e9 },
    { curveStepCount: 1e7 },
    { roughness: -1 },
    { stroke: { toString: "red" } },
    { fill: "x".repeat(1000) },
    { anythingElse: NaN },
    { strokeLineDash: new Array(1000).fill(1) },
  ];
  for (const options of bad) {
    assert.notEqual(validate(options, roughOptions), null, JSON.stringify(options));
  }
});
