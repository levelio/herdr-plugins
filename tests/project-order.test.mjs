import test from "node:test";
import assert from "node:assert/strict";

import { compareProjects, sortProjects } from "../plugins/studio/mods/studio-side/projectOrder.js";

const project = (name, extra = {}) => ({
  key: `k:${name}`,
  name,
  spaceCount: 1,
  pinned: false,
  ...extra,
});
const names = list => list.map(p => p.name);

test("used projects are ordered most recently used first", () => {
  const list = [project("alpha"), project("bravo"), project("charlie")];
  const sorted = sortProjects(list, { "k:alpha": 300, "k:bravo": 100, "k:charlie": 200 });
  assert.deepEqual(names(sorted), ["alpha", "charlie", "bravo"]);
});

test("pinned projects come first, newest pin usage first among themselves", () => {
  const list = [project("alpha", { pinned: true }), project("bravo", { pinned: true }), project("charlie")];
  const sorted = sortProjects(list, { "k:alpha": 1, "k:bravo": 2, "k:charlie": 999 });
  assert.deepEqual(names(sorted), ["bravo", "alpha", "charlie"]);
  assert.deepEqual(names(sortProjects(list)), ["alpha", "bravo", "charlie"]);
});

test("never-used projects sort below used ones, even with more open spaces", () => {
  const list = [project("alpha", { spaceCount: 9 }), project("zeta", { spaceCount: 0 })];
  assert.deepEqual(names(sortProjects(list, { "k:zeta": 1 })), ["zeta", "alpha"]);
});

test("never-used projects are alphabetical regardless of open spaces", () => {
  const list = [
    project("zeta", { spaceCount: 0 }),
    project("Bravo"),
    project("alpha", { spaceCount: 0 }),
    project("charlie"),
  ];
  assert.deepEqual(names(sortProjects(list)), ["alpha", "Bravo", "charlie", "zeta"]);
});

test("equal stamps fall back to the never-used order instead of swapping randomly", () => {
  const list = [project("bravo"), project("alpha")];
  assert.deepEqual(names(sortProjects(list, { "k:bravo": 5, "k:alpha": 5 })), ["alpha", "bravo"]);
});

test("names that differ only by case fall back to the project key", () => {
  const a = project("Foo", { key: "k:a" });
  const b = project("foo", { key: "k:b" });
  assert.deepEqual(
    sortProjects([b, a]).map(p => p.key),
    ["k:a", "k:b"],
  );
  assert.equal(compareProjects(a, { ...a, key: "k:a" }), 0);
});

test("malformed stamps count as never used", () => {
  const list = [project("alpha"), project("zeta")];
  assert.deepEqual(names(sortProjects(list, { "k:zeta": "soon", "k:alpha": null })), ["alpha", "zeta"]);
});

test("sorting leaves the input list untouched", () => {
  const list = [project("bravo"), project("alpha")];
  const sorted = sortProjects(list, { "k:alpha": 1 });
  assert.deepEqual(names(list), ["bravo", "alpha"]);
  assert.notEqual(sorted, list);
  assert.deepEqual(names(sorted), ["alpha", "bravo"]);
});
