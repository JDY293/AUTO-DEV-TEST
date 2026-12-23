(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AppConfig = factory();
  }
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const DEFAULT_CONFIG = Object.freeze({
    API_BASE_URL: "",
    REQUEST_TIMEOUT_MS: 8000,
    DEFAULT_HEADERS: Object.freeze({
      Accept: "application/json"
    })
  });

  function readRuntimeOverrides() {
    if (typeof globalThis !== "undefined" && globalThis.__APP_CONFIG__ && typeof globalThis.__APP_CONFIG__ === "object") {
      return globalThis.__APP_CONFIG__;
    }
    return {};
  }

  function normalizeBaseUrl(rawUrl) {
    if (typeof rawUrl !== "string") {
      return "";
    }
    return rawUrl.trim().replace(/\/+$/, "");
  }

  function resolveConfig(overrides) {
    const runtime = readRuntimeOverrides();
    const custom = overrides && typeof overrides === "object" ? overrides : {};

    const rawBaseUrl =
      custom.API_BASE_URL !== undefined
        ? custom.API_BASE_URL
        : custom.baseUrl !== undefined
        ? custom.baseUrl
        : runtime.API_BASE_URL !== undefined
        ? runtime.API_BASE_URL
        : DEFAULT_CONFIG.API_BASE_URL;

    const rawTimeout =
      custom.REQUEST_TIMEOUT_MS !== undefined
        ? custom.REQUEST_TIMEOUT_MS
        : custom.timeoutMs !== undefined
        ? custom.timeoutMs
        : runtime.REQUEST_TIMEOUT_MS !== undefined
        ? runtime.REQUEST_TIMEOUT_MS
        : DEFAULT_CONFIG.REQUEST_TIMEOUT_MS;

    const timeoutMs =
      typeof rawTimeout === "number" && Number.isFinite(rawTimeout) && rawTimeout > 0
        ? rawTimeout
        : DEFAULT_CONFIG.REQUEST_TIMEOUT_MS;

    const defaultHeaders = Object.assign(
      {},
      DEFAULT_CONFIG.DEFAULT_HEADERS,
      runtime.DEFAULT_HEADERS && typeof runtime.DEFAULT_HEADERS === "object" ? runtime.DEFAULT_HEADERS : {},
      custom.DEFAULT_HEADERS && typeof custom.DEFAULT_HEADERS === "object" ? custom.DEFAULT_HEADERS : {},
      custom.defaultHeaders && typeof custom.defaultHeaders === "object" ? custom.defaultHeaders : {}
    );

    return {
      API_BASE_URL: normalizeBaseUrl(rawBaseUrl),
      REQUEST_TIMEOUT_MS: timeoutMs,
      DEFAULT_HEADERS: defaultHeaders
    };
  }

  function requireApiBaseUrl(overrides) {
    const cfg = resolveConfig(overrides);
    if (!cfg.API_BASE_URL) {
      throw new Error("API_BASE_URL이 설정되지 않았습니다. Backend 주소를 먼저 설정해 주세요.");
    }
    return cfg.API_BASE_URL;
  }

  return {
    DEFAULT_CONFIG,
    normalizeBaseUrl,
    resolveConfig,
    requireApiBaseUrl
  };
});
