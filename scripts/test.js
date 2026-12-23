"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { STORAGE_KEY, createStore } = require("../src/js/todo-store");

const rootDir = path.resolve(__dirname, "..");
let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

runTest("1. 할 일 등록 및 공백 트림 처리", () => {
  const storage = createMemoryStorage();
  const store = createStore(storage);
  const item = store.addTodo("  장보기  ");
  assert.strictEqual(item.title, "장보기");
  assert.strictEqual(item.completed, false);
  assert.strictEqual(store.getCounts().total, 1);
});

runTest("2. 빈 입력 등록 거부 (예외 처리)", () => {
  const store = createStore(createMemoryStorage());
  assert.throws(() => store.addTodo("   "), /입력해 주세요/);
  assert.throws(() => store.addTodo(""), /입력해 주세요/);
  assert.strictEqual(store.getCounts().total, 0);
});

runTest("3. 할 일 수정 및 빈 수정 거부", () => {
  const store = createStore(createMemoryStorage());
  const item = store.addTodo("초기 제목");
  const updated = store.updateTodo(item.id, "  수정된 제목  ");
  assert.strictEqual(updated.title, "수정된 제목");
  assert.throws(() => store.updateTodo(item.id, "   "), /비어 있을 수 없습니다/);
  assert.throws(() => store.updateTodo("non-existent-id", "테스트"), /찾을 수 없습니다/);
});

runTest("4. 완료/미완료 상태 토글", () => {
  const store = createStore(createMemoryStorage());
  const item = store.addTodo("운동하기");
  const toggled1 = store.toggleTodo(item.id);
  assert.strictEqual(toggled1.completed, true);
  const toggled2 = store.toggleTodo(item.id);
  assert.strictEqual(toggled2.completed, false);
});

runTest("5. 전체 / 진행 중 / 완료 필터 및 카운트 검증", () => {
  const store = createStore(createMemoryStorage());
  const a = store.addTodo("할 일 A");
  const b = store.addTodo("할 일 B");
  store.addTodo("할 일 C");
  store.toggleTodo(a.id);

  assert.strictEqual(store.filterTodos("all").length, 3);
  assert.strictEqual(store.filterTodos("active").length, 2);
  assert.strictEqual(store.filterTodos("completed").length, 1);
  assert.strictEqual(store.filterTodos("completed")[0].id, a.id);

  const counts = store.getCounts();
  assert.deepStrictEqual(counts, { total: 3, active: 2, completed: 1 });

  store.deleteTodo(b.id);
  assert.deepStrictEqual(store.getCounts(), { total: 2, active: 1, completed: 1 });
});

runTest("6. 할 일 삭제 및 완료 항목 일괄 정리", () => {
  const store = createStore(createMemoryStorage());
  const a = store.addTodo("삭제 대상");
  const b = store.addTodo("완료 대상");
  store.toggleTodo(b.id);

  assert.strictEqual(store.deleteTodo(a.id), true);
  assert.strictEqual(store.deleteTodo(a.id), false);
  assert.strictEqual(store.clearCompleted(), 1);
  assert.strictEqual(store.getCounts().total, 0);
});

runTest("7. LocalStorage 저장 및 새로고침 후 데이터 유지 검증", () => {
  const storage = createMemoryStorage();
  const store1 = createStore(storage);
  const item = store1.addTodo("새로고침 유지 테스트");
  store1.toggleTodo(item.id);

  // Simulate full browser refresh by creating a brand-new store instance with same storage
  const store2 = createStore(storage);
  const loaded = store2.filterTodos("all");
  assert.strictEqual(loaded.length, 1);
  assert.strictEqual(loaded[0].title, "새로고침 유지 테스트");
  assert.strictEqual(loaded[0].completed, true);
});

runTest("8. 손상된 LocalStorage JSON 복구 (크래시 방지)", () => {
  const storage = createMemoryStorage();
  storage.setItem(STORAGE_KEY, "{broken-json");
  const store = createStore(storage);
  assert.strictEqual(store.getCounts().total, 0);
  store.addTodo("복구 후 정상 등록");
  assert.strictEqual(store.getCounts().total, 1);
});

runTest("9. HTML 필수 UI 요소 및 상대 경로 에셋 검증", () => {
  const html = fs.readFileSync(path.join(rootDir, "src", "index.html"), "utf8");
  assert.ok(html.includes('id="todo-form"'), "Missing #todo-form");
  assert.ok(html.includes('id="todo-input"'), "Missing #todo-input");
  assert.ok(html.includes('id="todo-list"'), "Missing #todo-list");
  assert.ok(html.includes('data-filter="all"'), "Missing all filter");
  assert.ok(html.includes('data-filter="active"'), "Missing active filter");
  assert.ok(html.includes('data-filter="completed"'), "Missing completed filter");
  assert.ok(html.includes('href="./styles.css"'), "Stylesheet must use relative path for GitHub Pages");
  assert.ok(html.includes('src="./js/todo-store.js"'), "todo-store.js must use relative path");
  assert.ok(html.includes('src="./js/app.js"'), "app.js must use relative path");
});

runTest("10. CSS 반응형 미디어 쿼리 및 JS 구문 검증", () => {
  const css = fs.readFileSync(path.join(rootDir, "src", "styles.css"), "utf8");
  assert.ok(/@media\s*\(max-width:/i.test(css), "Missing responsive @media rule");

  const jsFiles = [
    path.join(rootDir, "src", "js", "todo-store.js"),
    path.join(rootDir, "src", "js", "app.js"),
    path.join(rootDir, "scripts", "build.js")
  ];
  for (const file of jsFiles) {
    const res = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.strictEqual(res.status, 0, `Syntax check failed for ${file}: ${res.stderr}`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
