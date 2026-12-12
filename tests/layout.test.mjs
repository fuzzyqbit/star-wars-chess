import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutFor, WINDOW_W } from "../web/js/game.js";

test("a desktop-shaped window keeps the original layout", () => {
  const L = layoutFor(1280, 800);
  assert.equal(L.phone, false);
  assert.equal(L.h, 900);
  assert.equal(L.font, 1);
});

test("a tall phone gets a taller canvas, bigger text and a bottom button area", () => {
  const L = layoutFor(390, 760);
  assert.equal(L.phone, true);
  assert.ok(L.h > 900 && L.h <= 1700);
  assert.equal(Math.round(WINDOW_W * 760 / 390), L.h);
  assert.ok(L.font > 1.5);
  assert.ok(L.hudY1 <= L.h && L.hudY0 > L.boardY + 720 + 120);
});

test("a very tall screen is capped", () => {
  assert.equal(layoutFor(300, 2000).h, 1700);
});

test("a nearly square window is not treated as a phone", () => {
  assert.equal(layoutFor(800, 900).phone, false);
});
