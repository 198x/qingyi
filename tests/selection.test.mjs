import test from "node:test";
import assert from "node:assert/strict";
import { selectionChunks } from "../extension/selection-text.js";

test("保留选区内换行，不发送空白",()=>{
  assert.deepEqual(selectionChunks("   Hello\nworld.  "),["Hello\nworld."]);
  assert.deepEqual(selectionChunks("  "),[]);
});
test("长选区分批保留整句，避免拆开 Unicode 代理对",()=>{
  const sentence="Example sentence. ".repeat(140).trim();
  assert.deepEqual(selectionChunks(sentence+" "+"X".repeat(800)),[sentence,"X".repeat(800)]);
  const source="A".repeat(2799)+"🌏"+"B".repeat(3000);
  const parts=selectionChunks(source);
  assert.ok(parts.every(p=>p.length<=2800 && p.isWellFormed()));
  assert.equal(parts.join(""),source);
});
test("超过整页相同上限时拒绝而非截断",()=>{
  assert.throws(()=>selectionChunks("X".repeat(100001)),/10 万/);
});
