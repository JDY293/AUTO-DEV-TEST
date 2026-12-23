(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./config"));
  } else {
    root.TodoApi = factory(root.AppConfig);
  }
})(typeof self !== "undefined" ? self : globalThis, function (AppConfig) {
  "use strict";

  const VALID_FILTERS = new Set(["all", "active", "completed"]);
  const MAX_TITLE_LENGTH = 500;
  const MAX_IDEMPOTENCY_KEY_LENGTH = 100;

  class ApiClientError extends Error {
    constructor({ type, status = null, code = "API_CLIENT_ERROR", message = "API 요청 중 오류가 발생했습니다.", path = "", fieldErrors = [], cause = null }) {
      super(message);
      this.name = "ApiClientError";
      this.type = type || "HTTP_ERROR";
      this.status = status;
      this.code = code;
      this.path = path;
      this.fieldErrors = Array.isArray(fieldErrors) ? fieldErrors : [];
      if (cause) {
        this.cause = cause;
      }
    }
  }

  function assertPositiveId(id) {
    const num = typeof id === "number" ? id : typeof id === "string" && /^\d+$/.test(id.trim()) ? Number(id.trim()) : NaN;
    if (!Number.isSafeInteger(num) || num <= 0) {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "INVALID_PARAMETER",
        message: "유효한 양의 정수 ID가 필요합니다."
      });
    }
    return num;
  }

  function assertValidTitle(rawTitle) {
    if (typeof rawTitle !== "string") {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "VALIDATION_ERROR",
        message: "할 일 제목은 문자열이어야 합니다."
      });
    }
    const trimmed = rawTitle.trim();
    if (!trimmed || trimmed.length > MAX_TITLE_LENGTH) {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "VALIDATION_ERROR",
        message: `할 일 제목은 1자 이상 ${MAX_TITLE_LENGTH}자 이하로 입력해야 합니다.`
      });
    }
    return trimmed;
  }

  function normalizeFilter(filter) {
    if (filter === undefined || filter === null || filter === "") {
      return null;
    }
    if (typeof filter !== "string") {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "INVALID_FILTER",
        message: "필터 값은 문자열이어야 합니다."
      });
    }
    const normalized = filter.trim().toLowerCase();
    if (!VALID_FILTERS.has(normalized)) {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "INVALID_FILTER",
        message: "지원하지 않는 필터 값입니다. (all, active, completed)"
      });
    }
    return normalized;
  }

  function normalizeIdempotencyKey(idempotencyKey) {
    if (idempotencyKey === undefined || idempotencyKey === null) {
      return null;
    }
    if (typeof idempotencyKey !== "string") {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "INVALID_PARAMETER",
        message: "Idempotency-Key는 문자열이어야 합니다."
      });
    }
    const trimmed = idempotencyKey.trim();
    if (!trimmed) {
      return null;
    }
    if (trimmed.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new ApiClientError({
        type: "VALIDATION_ERROR",
        status: null,
        code: "INVALID_PARAMETER",
        message: `Idempotency-Key는 ${MAX_IDEMPOTENCY_KEY_LENGTH}자 이하여야 합니다.`
      });
    }
    return trimmed;
  }

  function createApiClient(options) {
    const opts = options && typeof options === "object" ? options : {};

    function getResolvedConfig() {
      if (AppConfig && typeof AppConfig.resolveConfig === "function") {
        return AppConfig.resolveConfig(opts);
      }
      const rawUrl = typeof opts.baseUrl === "string" ? opts.baseUrl.trim().replace(/\/+$/, "") : "";
      return {
        API_BASE_URL: rawUrl,
        REQUEST_TIMEOUT_MS: typeof opts.timeoutMs === "number" && opts.timeoutMs > 0 ? opts.timeoutMs : 8000,
        DEFAULT_HEADERS: Object.assign({ Accept: "application/json" }, opts.defaultHeaders || {})
      };
    }

    function getFetchImpl() {
      const fn = opts.fetchImpl || (typeof fetch === "function" ? fetch : null);
      if (typeof fn !== "function") {
        throw new ApiClientError({
          type: "CONFIG_ERROR",
          code: "FETCH_UNAVAILABLE",
          message: "현재 환경에서 Fetch API를 사용할 수 없습니다."
        });
      }
      return fn;
    }

    async function request(path, { method = "GET", headers = {}, body = undefined } = {}) {
      const cfg = getResolvedConfig();
      if (!cfg.API_BASE_URL) {
        throw new ApiClientError({
          type: "CONFIG_ERROR",
          code: "API_BASE_URL_MISSING",
          message: "API_BASE_URL이 설정되지 않았습니다. Backend 주소를 먼저 설정해 주세요.",
          path
        });
      }

      const fetchFn = getFetchImpl();
      const url = cfg.API_BASE_URL + path;
      const mergedHeaders = Object.assign({}, cfg.DEFAULT_HEADERS, headers);

      const init = {
        method,
        headers: mergedHeaders
      };

      if (body !== undefined) {
        mergedHeaders["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }

      const controller = typeof AbortController === "function" ? new AbortController() : null;
      let timerId = null;
      if (controller) {
        init.signal = controller.signal;
        timerId = setTimeout(() => {
          controller.abort();
        }, cfg.REQUEST_TIMEOUT_MS);
      }

      let response;
      try {
        response = await fetchFn(url, init);
      } catch (err) {
        if (err && (err.name === "AbortError" || (controller && controller.signal.aborted))) {
          throw new ApiClientError({
            type: "TIMEOUT_ERROR",
            code: "REQUEST_TIMEOUT",
            message: `요청 시간이 초과되었습니다. (${cfg.REQUEST_TIMEOUT_MS}ms)`,
            path,
            cause: err
          });
        }
        throw new ApiClientError({
          type: "NETWORK_ERROR",
          code: "NETWORK_ERROR",
          message: "서버에 연결할 수 없습니다. 네트워크 또는 Backend 실행 상태를 확인해 주세요.",
          path,
          cause: err
        });
      } finally {
        if (timerId !== null) {
          clearTimeout(timerId);
        }
      }

      if (response.status === 204) {
        return null;
      }

      const contentType =
        response.headers && typeof response.headers.get === "function"
          ? response.headers.get("content-type") || ""
          : "";

      let parsedBody = null;
      if (contentType.toLowerCase().includes("application/json")) {
        try {
          parsedBody = await response.json();
        } catch (_) {
          parsedBody = null;
        }
      } else if (typeof response.text === "function") {
        try {
          const text = await response.text();
          if (text) {
            try {
              parsedBody = JSON.parse(text);
            } catch (_) {
              parsedBody = { message: text };
            }
          }
        } catch (_) {
          parsedBody = null;
        }
      }

      if (!response.ok) {
        const errPayload = parsedBody && typeof parsedBody === "object" ? parsedBody : {};
        throw new ApiClientError({
          type: "HTTP_ERROR",
          status: response.status,
          code: typeof errPayload.code === "string" && errPayload.code ? errPayload.code : `HTTP_${response.status}`,
          message:
            typeof errPayload.message === "string" && errPayload.message
              ? errPayload.message
              : `요청 처리에 실패했습니다. (HTTP ${response.status})`,
          path: typeof errPayload.path === "string" ? errPayload.path : path,
          fieldErrors: Array.isArray(errPayload.fieldErrors) ? errPayload.fieldErrors : []
        });
      }

      return parsedBody;
    }

    async function getTodos(filter) {
      const normalized = normalizeFilter(filter);
      const query = normalized ? `?filter=${encodeURIComponent(normalized)}` : "";
      return request(`/api/todos${query}`, { method: "GET" });
    }

    async function getTodo(id) {
      const validId = assertPositiveId(id);
      return request(`/api/todos/${validId}`, { method: "GET" });
    }

    async function createTodo(data, idempotencyKey) {
      if (!data || typeof data !== "object") {
        throw new ApiClientError({
          type: "VALIDATION_ERROR",
          code: "VALIDATION_ERROR",
          message: "등록할 할 일 데이터가 필요합니다."
        });
      }
      const title = assertValidTitle(data.title);
      const payload = { title };
      if (data.completed !== undefined) {
        if (typeof data.completed !== "boolean") {
          throw new ApiClientError({
            type: "VALIDATION_ERROR",
            code: "VALIDATION_ERROR",
            message: "completed 값은 boolean이어야 합니다."
          });
        }
        payload.completed = data.completed;
      }

      const headers = {};
      const validKey = normalizeIdempotencyKey(idempotencyKey);
      if (validKey) {
        headers["Idempotency-Key"] = validKey;
      }

      return request("/api/todos", {
        method: "POST",
        headers,
        body: payload
      });
    }

    async function updateTodo(id, data) {
      const validId = assertPositiveId(id);
      if (!data || typeof data !== "object") {
        throw new ApiClientError({
          type: "VALIDATION_ERROR",
          code: "VALIDATION_ERROR",
          message: "수정할 할 일 데이터가 필요합니다."
        });
      }
      const title = assertValidTitle(data.title);
      return request(`/api/todos/${validId}`, {
        method: "PUT",
        body: { title }
      });
    }

    async function updateTodoCompleted(id, completed) {
      const validId = assertPositiveId(id);
      if (typeof completed !== "boolean") {
        throw new ApiClientError({
          type: "VALIDATION_ERROR",
          code: "VALIDATION_ERROR",
          message: "completed 값은 필수 boolean입니다."
        });
      }
      return request(`/api/todos/${validId}/complete`, {
        method: "PATCH",
        body: { completed }
      });
    }

    async function deleteTodo(id) {
      const validId = assertPositiveId(id);
      return request(`/api/todos/${validId}`, { method: "DELETE" });
    }

    async function deleteCompletedTodos() {
      return request("/api/todos/completed", { method: "DELETE" });
    }

    return {
      getTodos,
      getTodo,
      createTodo,
      updateTodo,
      updateTodoCompleted,
      deleteTodo,
      deleteCompletedTodos
    };
  }

  const defaultClient = createApiClient();

  return {
    ApiClientError,
    createApiClient,
    getTodos: defaultClient.getTodos,
    getTodo: defaultClient.getTodo,
    createTodo: defaultClient.createTodo,
    updateTodo: defaultClient.updateTodo,
    updateTodoCompleted: defaultClient.updateTodoCompleted,
    deleteTodo: defaultClient.deleteTodo,
    deleteCompletedTodos: defaultClient.deleteCompletedTodos
  };
});
