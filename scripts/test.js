"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { STORAGE_KEY, createStore } = require("../src/js/todo-store");
const AppConfig = require("../src/js/config");
const TodoApi = require("../src/js/todo-api");
const TodoMigration = require("../src/js/todo-migration");

const rootDir = path.resolve(__dirname, "..");
let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  let removeCalls = 0;
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      removeCalls++;
      map.delete(key);
    },
    getRemoveCalls() {
      return removeCalls;
    }
  };
}

async function main() {
  // === 기존 테스트 1~10 (무삭제·무약화 유지) ===
  await runTest("1. 할 일 등록 및 공백 트림 처리", () => {
    const storage = createMemoryStorage();
    const store = createStore(storage);
    const item = store.addTodo("  장보기  ");
    assert.strictEqual(item.title, "장보기");
    assert.strictEqual(item.completed, false);
    assert.strictEqual(store.getCounts().total, 1);
  });

  await runTest("2. 빈 입력 등록 거부 (예외 처리)", () => {
    const store = createStore(createMemoryStorage());
    assert.throws(() => store.addTodo("   "), /입력해 주세요/);
    assert.throws(() => store.addTodo(""), /입력해 주세요/);
    assert.strictEqual(store.getCounts().total, 0);
  });

  await runTest("3. 할 일 수정 및 빈 수정 거부", () => {
    const store = createStore(createMemoryStorage());
    const item = store.addTodo("초기 제목");
    const updated = store.updateTodo(item.id, "  수정된 제목  ");
    assert.strictEqual(updated.title, "수정된 제목");
    assert.throws(() => store.updateTodo(item.id, "   "), /비어 있을 수 없습니다/);
    assert.throws(() => store.updateTodo("non-existent-id", "테스트"), /찾을 수 없습니다/);
  });

  await runTest("4. 완료/미완료 상태 토글", () => {
    const store = createStore(createMemoryStorage());
    const item = store.addTodo("운동하기");
    const toggled1 = store.toggleTodo(item.id);
    assert.strictEqual(toggled1.completed, true);
    const toggled2 = store.toggleTodo(item.id);
    assert.strictEqual(toggled2.completed, false);
  });

  await runTest("5. 전체 / 진행 중 / 완료 필터 및 카운트 검증", () => {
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

  await runTest("6. 할 일 삭제 및 완료 항목 일괄 정리", () => {
    const store = createStore(createMemoryStorage());
    const a = store.addTodo("삭제 대상");
    const b = store.addTodo("완료 대상");
    store.toggleTodo(b.id);

    assert.strictEqual(store.deleteTodo(a.id), true);
    assert.strictEqual(store.deleteTodo(a.id), false);
    assert.strictEqual(store.clearCompleted(), 1);
    assert.strictEqual(store.getCounts().total, 0);
  });

  await runTest("7. LocalStorage 저장 및 새로고침 후 데이터 유지 검증", () => {
    const storage = createMemoryStorage();
    const store1 = createStore(storage);
    const item = store1.addTodo("새로고침 유지 테스트");
    store1.toggleTodo(item.id);

    const store2 = createStore(storage);
    const loaded = store2.filterTodos("all");
    assert.strictEqual(loaded.length, 1);
    assert.strictEqual(loaded[0].title, "새로고침 유지 테스트");
    assert.strictEqual(loaded[0].completed, true);
  });

  await runTest("8. 손상된 LocalStorage JSON 복구 (크래시 방지)", () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, "{broken-json");
    const store = createStore(storage);
    assert.strictEqual(store.getCounts().total, 0);
    store.addTodo("복구 후 정상 등록");
    assert.strictEqual(store.getCounts().total, 1);
  });

  await runTest("9. HTML 필수 UI 요소 및 상대 경로 에셋 검증", () => {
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

  await runTest("10. CSS 반응형 미디어 쿼리, [hidden] 규칙 및 전체 JS 구문 검증", () => {
    const css = fs.readFileSync(path.join(rootDir, "src", "styles.css"), "utf8");
    assert.ok(/@media\s*\(max-width:/i.test(css), "Missing responsive @media rule");
    assert.ok(/\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/i.test(css), "Missing [hidden] display:none !important rule");

    const jsFiles = [
      path.join(rootDir, "src", "js", "config.js"),
      path.join(rootDir, "src", "js", "todo-api.js"),
      path.join(rootDir, "src", "js", "todo-migration.js"),
      path.join(rootDir, "src", "js", "todo-store.js"),
      path.join(rootDir, "src", "js", "app.js"),
      path.join(rootDir, "scripts", "build.js")
    ];
    for (const file of jsFiles) {
      const res = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
      assert.strictEqual(res.status, 0, `Syntax check failed for ${file}: ${res.stderr}`);
    }
  });

  // === 신규 Frontend 모듈 통합 테스트 11~17 ===
  await runTest("11. config.js UMD 로딩 및 API_BASE_URL 설정 검증", () => {
    assert.strictEqual(typeof AppConfig.resolveConfig, "function");
    assert.strictEqual(typeof AppConfig.requireApiBaseUrl, "function");
    assert.throws(() => AppConfig.requireApiBaseUrl(), /API_BASE_URL/);
    const resolved = AppConfig.resolveConfig({ baseUrl: "http://localhost:8080/", timeoutMs: 5000 });
    assert.strictEqual(resolved.API_BASE_URL, "http://localhost:8080");
    assert.strictEqual(resolved.REQUEST_TIMEOUT_MS, 5000);
  });

  await runTest("12. todo-api.js 7개 함수 존재 및 Mock fetch CRUD 요청 검증", async () => {
    for (const fn of ["getTodos", "getTodo", "createTodo", "updateTodo", "updateTodoCompleted", "deleteTodo", "deleteCompletedTodos"]) {
      assert.strictEqual(typeof TodoApi[fn], "function", `Missing ${fn}`);
    }

    const calls = [];
    let nextResp = null;
    const client = TodoApi.createApiClient({
      baseUrl: "http://localhost:8080",
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return typeof nextResp === "function" ? nextResp(url, init) : nextResp;
      }
    });

    nextResp = { ok: true, status: 200, headers: new Map([["content-type", "application/json"]]), json: async () => ({ items: [], counts: { total: 0, active: 0, completed: 0 } }) };
    await client.getTodos("active");
    assert.strictEqual(calls.at(-1).url, "http://localhost:8080/api/todos?filter=active");

    nextResp = { ok: true, status: 201, headers: new Map([["content-type", "application/json"]]), json: async () => ({ id: 1, title: "테스트", completed: false }) };
    await client.createTodo({ title: " 테스트 ", completed: false }, "migrate:t1");
    assert.strictEqual(calls.at(-1).init.method, "POST");
    assert.strictEqual(calls.at(-1).init.headers["Idempotency-Key"], "migrate:t1");
    assert.deepStrictEqual(JSON.parse(calls.at(-1).init.body), { title: "테스트", completed: false });

    nextResp = { ok: true, status: 200, headers: new Map([["content-type", "application/json"]]), json: async () => ({ id: 1, title: "수정", completed: true }) };
    await client.updateTodo(1, { title: "수정" });
    assert.strictEqual(calls.at(-1).init.method, "PUT");

    await client.updateTodoCompleted(1, true);
    assert.strictEqual(calls.at(-1).init.method, "PATCH");
    assert.deepStrictEqual(JSON.parse(calls.at(-1).init.body), { completed: true });
    await assert.rejects(() => client.updateTodoCompleted(1, "true"), (e) => e.code === "VALIDATION_ERROR");
  });

  await runTest("13. todo-api.js HTTP 204 처리, HTTP 오류 파싱 및 네트워크 오류 처리", async () => {
    let nextResp = null;
    const client = TodoApi.createApiClient({
      baseUrl: "http://localhost:8080",
      fetchImpl: async (url, init) => (typeof nextResp === "function" ? nextResp(url, init) : nextResp)
    });

    let jsonCalled = false;
    nextResp = { ok: true, status: 204, headers: new Map(), json: async () => { jsonCalled = true; } };
    assert.strictEqual(await client.deleteTodo(1), null);
    assert.strictEqual(jsonCalled, false);

    nextResp = {
      ok: false,
      status: 400,
      headers: new Map([["content-type", "application/json"]]),
      json: async () => ({ status: 400, code: "VALIDATION_ERROR", message: "제목 오류", path: "/api/todos", fieldErrors: [{ field: "title", reason: "blank" }] })
    };
    await assert.rejects(
      () => client.createTodo({ title: "테스트" }),
      (e) => e instanceof TodoApi.ApiClientError && e.type === "HTTP_ERROR" && e.status === 400 && e.code === "VALIDATION_ERROR"
    );

    nextResp = () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(
      () => client.getTodos(),
      (e) => e instanceof TodoApi.ApiClientError && e.type === "NETWORK_ERROR"
    );
  });

  await runTest("14. todo-migration.js 초기 pending 건수 계산 (원본 0건 / 2건 / 메타 존재)", () => {
    const SRC = TodoMigration.SOURCE_STORAGE_KEY;
    const META = TodoMigration.META_STORAGE_KEY;

    // 원본 0건 -> pending 0
    const st0 = createMemoryStorage();
    const m0 = TodoMigration.createMigrationManager({ storage: st0, apiClient: { createTodo: async () => ({ id: 1 }) } });
    const s0 = m0.getMigrationStatus();
    assert.strictEqual(s0.total, 0);
    assert.strictEqual(s0.pending, 0);
    assert.strictEqual(s0.status, "idle");

    // 원본 2건 & 메타 없음 -> pending 2
    const orig2 = JSON.stringify([
      { id: "todo-1", title: "첫째", completed: false },
      { id: "todo-2", title: "둘째", completed: true }
    ]);
    const st2 = createMemoryStorage({ [SRC]: orig2 });
    const m2 = TodoMigration.createMigrationManager({ storage: st2, apiClient: { createTodo: async () => ({ id: 1 }) } });
    const s2 = m2.getMigrationStatus();
    assert.strictEqual(s2.total, 2);
    assert.strictEqual(s2.pending, 2);
    assert.strictEqual(s2.migrated, 0);
    assert.strictEqual(s2.failed, 0);
    assert.strictEqual(s2.status, "pending");
    assert.strictEqual(st2.getItem(META), null); // read-only check must not write metadata
  });

  await runTest("15. todo-migration.js 초기화, 전체 이전, 중복 건너뛰기 및 원본 보존", async () => {
    const SRC = TodoMigration.SOURCE_STORAGE_KEY;
    const orig = JSON.stringify([
      { id: "todo-a", title: "항목 A", completed: false },
      { id: "todo-b", title: "항목 B", completed: true }
    ]);
    const st = createMemoryStorage({ [SRC]: orig });
    let calls = 0;
    const mgr = TodoMigration.createMigrationManager({
      storage: st,
      apiClient: { createTodo: async () => ({ id: ++calls + 100 }) }
    });

    const initMeta = mgr.initializeMigration();
    assert.strictEqual(initMeta.status, "pending");

    const res1 = await mgr.migrateTodos();
    assert.strictEqual(res1.status, "completed");
    assert.strictEqual(res1.migrated, 2);
    assert.strictEqual(res1.pending, 0);
    assert.strictEqual(st.getItem(SRC), orig);
    assert.strictEqual(st.getRemoveCalls(), 0);

    // 이미 이전된 항목 건너뛰기
    await mgr.migrateTodos();
    assert.strictEqual(calls, 2);
  });

  await runTest("16. todo-migration.js 부분 실패, 재시도 및 손상 메타데이터 보호", async () => {
    const SRC = TodoMigration.SOURCE_STORAGE_KEY;
    const META = TodoMigration.META_STORAGE_KEY;
    const orig = JSON.stringify([
      { id: "todo-1", title: "성공 1", completed: false },
      { id: "todo-2", title: "실패 후 재시도 2", completed: true }
    ]);
    const st = createMemoryStorage({ [SRC]: orig });
    let failOnce = true;
    const keys = [];
    const mgr = TodoMigration.createMigrationManager({
      storage: st,
      apiClient: {
        createTodo: async (_p, key) => {
          keys.push(key);
          if (key === "migrate:todo-2" && failOnce) {
            failOnce = false;
            throw new TodoApi.ApiClientError({ type: "HTTP_ERROR", status: 500, code: "INTERNAL_SERVER_ERROR", message: "일시 오류" });
          }
          return { id: keys.length + 50 };
        }
      }
    });

    const partial = await mgr.migrateTodos();
    assert.strictEqual(partial.status, "partial");
    assert.strictEqual(partial.migrated, 1);
    assert.strictEqual(partial.failed, 1);
    assert.strictEqual(st.getItem(SRC), orig);

    const retried = await mgr.retryFailedTodos();
    assert.strictEqual(retried.status, "completed");
    assert.strictEqual(retried.migrated, 2);
    assert.strictEqual(keys.length, 3);
    assert.strictEqual(keys[2], "migrate:todo-2");

    // 손상 메타데이터 보호
    const stBad = createMemoryStorage({ [SRC]: orig, [META]: "{corrupted" });
    const mgrBad = TodoMigration.createMigrationManager({ storage: stBad, apiClient: { createTodo: async () => ({ id: 1 }) } });
    assert.throws(() => mgrBad.getMigrationStatus(), (e) => e.code === "CORRUPTED_METADATA");
    assert.strictEqual(stBad.getItem(SRC), orig);
    assert.strictEqual(stBad.getItem(META), "{corrupted");
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
