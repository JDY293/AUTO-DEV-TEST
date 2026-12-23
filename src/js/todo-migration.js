(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./todo-api"));
  } else {
    root.TodoMigration = factory(root.TodoApi);
  }
})(typeof self !== "undefined" ? self : globalThis, function (TodoApi) {
  "use strict";

  const SOURCE_STORAGE_KEY = "auto-dev-test.todos.v1";
  const META_STORAGE_KEY = "auto-dev-test.migration.v2";
  const MAX_IDEMPOTENCY_KEY_LENGTH = 100;

  class MigrationError extends Error {
    constructor(code, message, cause = null) {
      super(message);
      this.name = "MigrationError";
      this.code = code;
      if (cause) {
        this.cause = cause;
      }
    }
  }

  function buildIdempotencyKey(localId) {
    const raw = "migrate:" + String(localId || "").trim();
    return raw.length > MAX_IDEMPOTENCY_KEY_LENGTH ? raw.slice(0, MAX_IDEMPOTENCY_KEY_LENGTH) : raw;
  }

  function isUncertainApiError(err) {
    if (!err || typeof err !== "object") {
      return false;
    }
    return err.type === "TIMEOUT_ERROR" || err.type === "NETWORK_ERROR";
  }

  function computeOverallStatus(itemsMap, totalSource) {
    if (totalSource === 0) {
      return "idle";
    }
    const entries = Object.values(itemsMap);
    if (entries.length === 0) {
      return "pending";
    }
    let migrated = 0;
    let failed = 0;
    let pending = 0;
    for (const entry of entries) {
      if (entry.status === "migrated") migrated++;
      else if (entry.status === "failed") failed++;
      else pending++;
    }
    if (migrated === entries.length) return "completed";
    if (failed > 0) return "partial";
    if (pending === entries.length) return "pending";
    return "in_progress";
  }

  function createMigrationManager(options) {
    const opts = options && typeof options === "object" ? options : {};
    let activeRunPromise = null;

    function resolveStorage() {
      const s =
        opts.storage ||
        (typeof window !== "undefined" && window.localStorage ? window.localStorage : null);
      if (!s || typeof s.getItem !== "function" || typeof s.setItem !== "function") {
        throw new MigrationError("STORAGE_UNAVAILABLE", "사용 가능한 LocalStorage가 없습니다.");
      }
      return s;
    }

    function resolveApiClient() {
      const client = opts.apiClient || TodoApi;
      if (!client || typeof client.createTodo !== "function") {
        throw new MigrationError("API_CLIENT_UNAVAILABLE", "사용 가능한 TodoApi 클라이언트가 없습니다.");
      }
      return client;
    }

    // Strictly READ-ONLY on SOURCE_STORAGE_KEY (never modifies or deletes original data)
    function readSourceTodos(storage) {
      const raw = storage.getItem(SOURCE_STORAGE_KEY);
      if (raw === null || raw === undefined || raw === "") {
        return { exists: false, valid: true, items: [] };
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        throw new MigrationError(
          "INVALID_SOURCE_DATA",
          "기존 LocalStorage 원본 데이터가 손상되어 마이그레이션을 진행할 수 없습니다. 원본 데이터는 그대로 보존됩니다.",
          err
        );
      }
      if (!Array.isArray(parsed)) {
        throw new MigrationError(
          "INVALID_SOURCE_DATA",
          "기존 LocalStorage 원본 데이터 형식이 배열이 아닙니다. 원본 데이터는 그대로 보존됩니다."
        );
      }
      // Return shallow copies so original array/objects are never mutated
      return {
        exists: parsed.length > 0,
        valid: true,
        items: parsed.map((item) => (item && typeof item === "object" ? Object.assign({}, item) : item))
      };
    }

    function readMetadata(storage) {
      const raw = storage.getItem(META_STORAGE_KEY);
      if (raw === null || raw === undefined || raw === "") {
        return null;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        throw new MigrationError(
          "CORRUPTED_METADATA",
          "마이그레이션 메타데이터가 손상되었습니다. 원본 데이터는 보존되며 안전을 위해 중단합니다.",
          err
        );
      }
      if (
        !parsed ||
        typeof parsed !== "object" ||
        parsed.version !== 2 ||
        !parsed.items ||
        typeof parsed.items !== "object" ||
        Array.isArray(parsed.items)
      ) {
        throw new MigrationError(
          "CORRUPTED_METADATA",
          "마이그레이션 메타데이터 스키마가 유효하지 않습니다. 원본 데이터는 보존되며 안전을 위해 중단합니다."
        );
      }
      return parsed;
    }

    function saveMetadata(storage, meta) {
      meta.updatedAt = new Date().toISOString();
      storage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    }

    function buildSummaryFrom(meta, sourceCount) {
      const itemsMap = meta && meta.items ? meta.items : {};
      const entries = Object.values(itemsMap);
      let pending = 0;
      let migrated = 0;
      let failed = 0;
      let uncertainCount = 0;
      const localToRemoteMap = {};

      for (const entry of entries) {
        if (entry.status === "migrated") {
          migrated++;
          if (entry.remoteId !== null && entry.remoteId !== undefined) {
            localToRemoteMap[entry.localId] = entry.remoteId;
          }
        } else if (entry.status === "failed") {
          failed++;
          if (entry.uncertainOutcome) {
            uncertainCount++;
          }
        } else {
          pending++;
        }
      }

      if (!meta) {
        pending = sourceCount;
      }

      return {
        status: meta ? meta.status : sourceCount === 0 ? "idle" : "pending",
        hasSourceData: sourceCount > 0,
        total: meta ? entries.length : sourceCount,
        pending,
        migrated,
        failed,
        uncertainCount,
        localToRemoteMap,
        isRunning: activeRunPromise !== null,
        updatedAt: meta ? meta.updatedAt : null
      };
    }

    function getMigrationStatus() {
      const storage = resolveStorage();
      const source = readSourceTodos(storage);
      const meta = readMetadata(storage);
      const summary = buildSummaryFrom(meta, source.items.length);
      return Object.assign({}, summary, {
        items: meta && meta.items ? JSON.parse(JSON.stringify(meta.items)) : {}
      });
    }

    function getMigrationSummary() {
      const storage = resolveStorage();
      const source = readSourceTodos(storage);
      const meta = readMetadata(storage);
      return buildSummaryFrom(meta, source.items.length);
    }

    function initializeMigration() {
      const storage = resolveStorage();
      const source = readSourceTodos(storage);
      const existingMeta = readMetadata(storage);

      const meta = existingMeta
        ? {
            version: 2,
            status: existingMeta.status || "pending",
            updatedAt: existingMeta.updatedAt || new Date().toISOString(),
            items: Object.assign({}, existingMeta.items)
          }
        : {
            version: 2,
            status: source.items.length === 0 ? "idle" : "pending",
            updatedAt: new Date().toISOString(),
            items: {}
          };

      if (source.items.length === 0) {
        meta.status = "idle";
        if (existingMeta) {
          saveMetadata(storage, meta);
        }
        return meta;
      }

      source.items.forEach((item, idx) => {
        const hasValidObj = item && typeof item === "object";
        const localId =
          hasValidObj && typeof item.id === "string" && item.id.trim()
            ? item.id.trim()
            : `invalid-index-${idx}`;

        if (meta.items[localId]) {
          // Preserve existing migrated/failed/pending state across browser reconnects
          return;
        }

        const title = hasValidObj && typeof item.title === "string" ? item.title.trim() : "";
        if (!hasValidObj || !title) {
          meta.items[localId] = {
            localId,
            remoteId: null,
            status: "failed",
            error: "원본 할 일 항목의 id 또는 title이 유효하지 않습니다.",
            uncertainOutcome: false,
            migratedAt: null,
            idempotencyKey: buildIdempotencyKey(localId)
          };
          return;
        }

        meta.items[localId] = {
          localId,
          remoteId: null,
          status: "pending",
          error: "",
          uncertainOutcome: false,
          migratedAt: null,
          idempotencyKey: buildIdempotencyKey(localId)
        };
      });

      meta.status = computeOverallStatus(meta.items, source.items.length);
      saveMetadata(storage, meta);
      return meta;
    }

    async function executeMigrationPass(onlyFailed) {
      if (activeRunPromise) {
        return activeRunPromise;
      }

      activeRunPromise = (async () => {
        const storage = resolveStorage();
        const apiClient = resolveApiClient();
        const source = readSourceTodos(storage);
        const meta = initializeMigration();

        if (source.items.length === 0) {
          return buildSummaryFrom(meta, 0);
        }

        const sourceById = new Map();
        source.items.forEach((item, idx) => {
          const localId =
            item && typeof item === "object" && typeof item.id === "string" && item.id.trim()
              ? item.id.trim()
              : `invalid-index-${idx}`;
          sourceById.set(localId, item);
        });

        meta.status = "in_progress";
        saveMetadata(storage, meta);

        for (const [localId, entry] of Object.entries(meta.items)) {
          if (entry.status === "migrated") {
            continue;
          }
          if (onlyFailed && entry.status !== "failed") {
            continue;
          }

          const rawItem = sourceById.get(localId);
          const cleanTitle =
            rawItem && typeof rawItem === "object" && typeof rawItem.title === "string"
              ? rawItem.title.trim()
              : "";

          if (!cleanTitle) {
            entry.status = "failed";
            entry.error = "원본 할 일 제목이 비어 있어 이전할 수 없습니다.";
            entry.uncertainOutcome = false;
            saveMetadata(storage, meta);
            continue;
          }

          const payload = {
            title: cleanTitle,
            completed: Boolean(rawItem.completed)
          };

          try {
            const created = await apiClient.createTodo(payload, entry.idempotencyKey);
            if (!created || created.id === undefined || created.id === null) {
              entry.status = "failed";
              entry.error = "서버 응답에서 생성된 TODO ID를 확인할 수 없습니다. 중복 등록 가능성을 확인해 주세요.";
              entry.uncertainOutcome = true;
            } else {
              entry.remoteId = created.id;
              entry.status = "migrated";
              entry.error = "";
              entry.uncertainOutcome = false;
              entry.migratedAt = new Date().toISOString();
            }
          } catch (err) {
            entry.status = "failed";
            const uncertain = isUncertainApiError(err);
            entry.uncertainOutcome = uncertain;
            const baseMsg = err && err.message ? err.message : "알 수 없는 오류로 이전에 실패했습니다.";
            entry.error = uncertain
              ? `${baseMsg} (서버 응답 미수신: 실제 저장 여부 불명확, 서버 재시작 시 중복 등록 가능)`
              : baseMsg;
          }

          // Persist after each item so state survives browser close/reconnect
          saveMetadata(storage, meta);
        }

        meta.status = computeOverallStatus(meta.items, source.items.length);
        saveMetadata(storage, meta);
        return buildSummaryFrom(meta, source.items.length);
      })();

      try {
        return await activeRunPromise;
      } finally {
        activeRunPromise = null;
      }
    }

    function migrateTodos() {
      return executeMigrationPass(false);
    }

    function retryFailedTodos() {
      return executeMigrationPass(true);
    }

    return {
      getMigrationStatus,
      initializeMigration,
      migrateTodos,
      retryFailedTodos,
      getMigrationSummary
    };
  }

  const defaultManager = createMigrationManager();

  return {
    SOURCE_STORAGE_KEY,
    META_STORAGE_KEY,
    MigrationError,
    buildIdempotencyKey,
    createMigrationManager,
    getMigrationStatus: defaultManager.getMigrationStatus,
    initializeMigration: defaultManager.initializeMigration,
    migrateTodos: defaultManager.migrateTodos,
    retryFailedTodos: defaultManager.retryFailedTodos,
    getMigrationSummary: defaultManager.getMigrationSummary
  };
});
