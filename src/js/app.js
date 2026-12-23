(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const localStore = window.TodoStore ? window.TodoStore.createStore(window.localStorage) : null;
  const apiClient = window.TodoApi ? window.TodoApi.createApiClient() : null;
  const migrationManager =
    window.TodoMigration && apiClient
      ? window.TodoMigration.createMigrationManager({
          storage: window.localStorage,
          apiClient
        })
      : null;

  let mode = "local"; // "api" | "local"
  let currentFilter = "all";
  let editingId = null; // normalized String ID
  let isBusy = false;
  let visibleTodos = [];
  let currentCounts = { total: 0, active: 0, completed: 0 };
  let migrationStatus = null;
  let migrationErrorMsg = "";

  const formEl = document.getElementById("todo-form");
  const inputEl = document.getElementById("todo-input");
  const addBtnEl = document.getElementById("add-btn");
  const feedbackEl = document.getElementById("form-feedback");
  const listEl = document.getElementById("todo-list");
  const emptyEl = document.getElementById("empty-state");
  const loadingEl = document.getElementById("loading-indicator");
  const filterBtns = Array.from(document.querySelectorAll(".filter-btn"));
  const clearCompletedBtn = document.getElementById("clear-completed-btn");
  const countAllEl = document.getElementById("count-all");
  const countActiveEl = document.getElementById("count-active");
  const countCompletedEl = document.getElementById("count-completed");

  const sourceBannerEl = document.getElementById("data-source-banner");
  const sourceTextEl = document.getElementById("data-source-text");
  const retryConnectBtn = document.getElementById("retry-connect-btn");

  const migrationPanelEl = document.getElementById("migration-panel");
  const migrationSummaryEl = document.getElementById("migration-summary");
  const migrationWarningEl = document.getElementById("migration-warning");
  const migrateBtn = document.getElementById("migrate-btn");
  const retryMigrationBtn = document.getElementById("retry-migration-btn");

  function normalizeId(id) {
    return id === null || id === undefined ? "" : String(id);
  }

  function setFeedback(message) {
    feedbackEl.textContent = message || "";
  }

  function formatErrorMessage(err) {
    if (!err) return "알 수 없는 오류가 발생했습니다.";
    if (Array.isArray(err.fieldErrors) && err.fieldErrors.length > 0 && err.fieldErrors[0].reason) {
      return `${err.message} (${err.fieldErrors[0].field}: ${err.fieldErrors[0].reason})`;
    }
    return err.message || "요청 처리 중 오류가 발생했습니다.";
  }

  function setBusy(nextBusy, loadingMessage) {
    isBusy = Boolean(nextBusy);
    if (loadingEl) {
      loadingEl.hidden = !isBusy;
      if (loadingMessage) {
        loadingEl.textContent = loadingMessage;
      }
    }
    if (addBtnEl) addBtnEl.disabled = isBusy;
    if (clearCompletedBtn) clearCompletedBtn.disabled = isBusy;
    if (retryConnectBtn) retryConnectBtn.disabled = isBusy;
    if (migrateBtn) migrateBtn.disabled = isBusy;
    if (retryMigrationBtn) retryMigrationBtn.disabled = isBusy;
    filterBtns.forEach((btn) => {
      btn.disabled = isBusy;
    });
  }

  function updateSourceBanner(reasonText) {
    if (!sourceBannerEl || !sourceTextEl) return;
    sourceBannerEl.hidden = false;
    sourceBannerEl.classList.remove("mode-api", "mode-local");
    if (mode === "api") {
      sourceBannerEl.classList.add("mode-api");
      sourceTextEl.textContent = "데이터 출처: Backend REST API (서버 저장)";
      if (retryConnectBtn) retryConnectBtn.hidden = true;
    } else {
      sourceBannerEl.classList.add("mode-local");
      sourceTextEl.textContent = reasonText
        ? `데이터 출처: 로컬 저장소(LocalStorage) — ${reasonText}`
        : "데이터 출처: 로컬 저장소(LocalStorage) — Backend 미연결";
      if (retryConnectBtn) retryConnectBtn.hidden = false;
    }
  }

  function refreshMigrationStatus() {
    migrationErrorMsg = "";
    if (!migrationManager) {
      migrationStatus = null;
      return;
    }
    try {
      migrationStatus = migrationManager.getMigrationStatus();
    } catch (err) {
      migrationStatus = null;
      migrationErrorMsg = formatErrorMessage(err);
    }
  }

  function renderMigrationPanel() {
    if (!migrationPanelEl) return;

    if (mode !== "api") {
      migrationPanelEl.hidden = true;
      return;
    }

    if (migrationErrorMsg) {
      migrationPanelEl.hidden = false;
      migrationSummaryEl.textContent = "기존 로컬 데이터 상태를 읽는 중 오류가 발생했습니다. 원본 데이터는 보존됩니다.";
      migrationWarningEl.textContent = migrationErrorMsg;
      migrationWarningEl.hidden = false;
      if (migrateBtn) migrateBtn.hidden = true;
      if (retryMigrationBtn) retryMigrationBtn.hidden = true;
      return;
    }

    if (!migrationStatus || !migrationStatus.hasSourceData || migrationStatus.status === "completed") {
      migrationPanelEl.hidden = true;
      return;
    }

    migrationPanelEl.hidden = false;
    migrationSummaryEl.textContent =
      `기존 로컬 할 일 ${migrationStatus.total}건 중 완료 ${migrationStatus.migrated}건 · 대기 ${migrationStatus.pending}건 · 실패 ${migrationStatus.failed}건 (원본 데이터 보존됨)`;

    if (migrationStatus.uncertainCount > 0) {
      migrationWarningEl.textContent =
        `응답 미수신 항목 ${migrationStatus.uncertainCount}건: 서버 재시작 시 중복 등록 가능성이 있으므로 목록을 확인한 뒤 재시도하세요.`;
      migrationWarningEl.hidden = false;
    } else if (migrationStatus.failed > 0) {
      migrationWarningEl.textContent =
        `일부 항목(${migrationStatus.failed}건) 이전에 실패했습니다. 원본 데이터는 안전하게 보존되어 있으며 실패 항목만 재시도할 수 있습니다.`;
      migrationWarningEl.hidden = false;
    } else {
      migrationWarningEl.textContent = "";
      migrationWarningEl.hidden = true;
    }

    if (migrateBtn) {
      migrateBtn.hidden = migrationStatus.pending === 0 && migrationStatus.failed > 0;
    }
    if (retryMigrationBtn) {
      retryMigrationBtn.hidden = migrationStatus.failed === 0;
    }
  }

  function hasPendingLocalMigration() {
    return Boolean(
      mode === "api" &&
      migrationStatus &&
      migrationStatus.hasSourceData &&
      migrationStatus.status !== "completed"
    );
  }

  function syncLocalState() {
    if (!localStore) {
      visibleTodos = [];
      currentCounts = { total: 0, active: 0, completed: 0 };
      return;
    }
    visibleTodos = localStore.filterTodos(currentFilter);
    currentCounts = localStore.getCounts();
  }

  async function loadFromApi() {
    const res = await apiClient.getTodos(currentFilter);
    visibleTodos = res && Array.isArray(res.items) ? res.items : [];
    currentCounts =
      res && res.counts
        ? {
            total: Number(res.counts.total) || 0,
            active: Number(res.counts.active) || 0,
            completed: Number(res.counts.completed) || 0
          }
        : { total: visibleTodos.length, active: 0, completed: 0 };
  }

  function render() {
    countAllEl.textContent = String(currentCounts.total);
    countActiveEl.textContent = String(currentCounts.active);
    countCompletedEl.textContent = String(currentCounts.completed);
    clearCompletedBtn.hidden = currentCounts.completed === 0;

    filterBtns.forEach((btn) => {
      const active = btn.dataset.filter === currentFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    renderMigrationPanel();
    listEl.innerHTML = "";

    if (visibleTodos.length === 0) {
      emptyEl.hidden = false;
      if (hasPendingLocalMigration() && currentCounts.total === 0) {
        emptyEl.textContent =
          "서버에 아직 이전된 할 일이 없습니다. 기존 브라우저 할 일은 안전하게 보존되어 있으니 상단의 '서버로 이전'을 진행해 주세요.";
      } else if (currentFilter === "active") {
        emptyEl.textContent = "진행 중인 할 일이 없습니다.";
      } else if (currentFilter === "completed") {
        emptyEl.textContent = "완료된 할 일이 없습니다.";
      } else {
        emptyEl.textContent = "등록된 할 일이 없습니다. 첫 할 일을 추가해 보세요.";
      }
      return;
    }

    emptyEl.hidden = true;

    visibleTodos.forEach((todo) => {
      const todoIdStr = normalizeId(todo.id);
      const li = document.createElement("li");
      li.className = "todo-item" + (todo.completed ? " completed" : "");
      li.dataset.id = todoIdStr;

      const mainDiv = document.createElement("div");
      mainDiv.className = "todo-main";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "todo-checkbox";
      checkbox.checked = Boolean(todo.completed);
      checkbox.disabled = isBusy;
      checkbox.setAttribute("aria-label", `${todo.title} 완료 상태 변경`);
      checkbox.addEventListener("change", () => {
        handleToggleTodo(todo, checkbox);
      });

      mainDiv.appendChild(checkbox);

      const actionsDiv = document.createElement("div");
      actionsDiv.className = "todo-actions";

      if (editingId === todoIdStr) {
        const editInput = document.createElement("input");
        editInput.type = "text";
        editInput.className = "edit-input";
        editInput.value = todo.title;
        editInput.maxLength = 120;
        editInput.disabled = isBusy;
        editInput.setAttribute("aria-label", "할 일 수정 입력");

        const commitEdit = () => {
          handleUpdateTodoTitle(todo, editInput.value, editInput);
        };

        editInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitEdit();
          } else if (e.key === "Escape") {
            editingId = null;
            setFeedback("");
            render();
          }
        });

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn btn-primary";
        saveBtn.textContent = "저장";
        saveBtn.disabled = isBusy;
        saveBtn.addEventListener("click", commitEdit);

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-ghost";
        cancelBtn.textContent = "취소";
        cancelBtn.disabled = isBusy;
        cancelBtn.addEventListener("click", () => {
          editingId = null;
          setFeedback("");
          render();
        });

        mainDiv.appendChild(editInput);
        actionsDiv.appendChild(saveBtn);
        actionsDiv.appendChild(cancelBtn);

        setTimeout(() => editInput.focus(), 0);
      } else {
        const titleSpan = document.createElement("span");
        titleSpan.className = "todo-title";
        titleSpan.textContent = todo.title;
        mainDiv.appendChild(titleSpan);

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "btn btn-ghost";
        editBtn.textContent = "수정";
        editBtn.disabled = isBusy;
        editBtn.addEventListener("click", () => {
          if (isBusy) return;
          editingId = todoIdStr;
          setFeedback("");
          render();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger";
        delBtn.textContent = "삭제";
        delBtn.disabled = isBusy;
        delBtn.addEventListener("click", () => {
          handleDeleteTodo(todo);
        });

        actionsDiv.appendChild(editBtn);
        actionsDiv.appendChild(delBtn);
      }

      li.appendChild(mainDiv);
      li.appendChild(actionsDiv);
      listEl.appendChild(li);
    });
  }

  async function runBusyTask(loadingMessage, fn) {
    if (isBusy) return;
    setBusy(true, loadingMessage);
    render();
    try {
      await fn();
    } finally {
      setBusy(false);
      render();
    }
  }

  async function handleAddTodo() {
    const rawTitle = inputEl.value;
    if (mode === "local") {
      try {
        localStore.addTodo(rawTitle);
        inputEl.value = "";
        setFeedback("");
        syncLocalState();
        render();
        inputEl.focus();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
        inputEl.focus();
      }
      return;
    }

    await runBusyTask("할 일을 등록하는 중입니다...", async () => {
      try {
        await apiClient.createTodo({ title: rawTitle, completed: false });
        inputEl.value = "";
        setFeedback("");
        await loadFromApi();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
      }
    });
    inputEl.focus();
  }

  async function handleUpdateTodoTitle(todo, newTitle, editInput) {
    if (mode === "local") {
      try {
        localStore.updateTodo(todo.id, newTitle);
        editingId = null;
        setFeedback("");
        syncLocalState();
        render();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
        if (editInput) editInput.focus();
      }
      return;
    }

    await runBusyTask("할 일을 수정하는 중입니다...", async () => {
      try {
        await apiClient.updateTodo(todo.id, { title: newTitle });
        editingId = null;
        setFeedback("");
        await loadFromApi();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
        if (err && err.status === 404) {
          editingId = null;
          await loadFromApi().catch(() => {});
        }
      }
    });
  }

  async function handleToggleTodo(todo, checkbox) {
    const nextCompleted = !Boolean(todo.completed);
    if (mode === "local") {
      try {
        localStore.toggleTodo(todo.id);
        setFeedback("");
        syncLocalState();
        render();
      } catch (err) {
        checkbox.checked = Boolean(todo.completed);
        setFeedback(formatErrorMessage(err));
      }
      return;
    }

    await runBusyTask("완료 상태를 변경하는 중입니다...", async () => {
      try {
        await apiClient.updateTodoCompleted(todo.id, nextCompleted);
        setFeedback("");
        await loadFromApi();
      } catch (err) {
        checkbox.checked = Boolean(todo.completed);
        setFeedback(formatErrorMessage(err));
        if (err && err.status === 404) {
          await loadFromApi().catch(() => {});
        }
      }
    });
  }

  async function handleDeleteTodo(todo) {
    const todoIdStr = normalizeId(todo.id);
    if (mode === "local") {
      localStore.deleteTodo(todo.id);
      if (editingId === todoIdStr) editingId = null;
      setFeedback("");
      syncLocalState();
      render();
      return;
    }

    await runBusyTask("할 일을 삭제하는 중입니다...", async () => {
      try {
        await apiClient.deleteTodo(todo.id);
        if (editingId === todoIdStr) editingId = null;
        setFeedback("");
        await loadFromApi();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
        if (err && err.status === 404) {
          await loadFromApi().catch(() => {});
        }
      }
    });
  }

  async function handleClearCompleted() {
    if (mode === "local") {
      localStore.clearCompleted();
      editingId = null;
      setFeedback("");
      syncLocalState();
      render();
      return;
    }

    await runBusyTask("완료 항목을 정리하는 중입니다...", async () => {
      try {
        await apiClient.deleteCompletedTodos();
        editingId = null;
        setFeedback("");
        await loadFromApi();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
      }
    });
  }

  async function handleFilterChange(nextFilter) {
    if (isBusy) return;
    currentFilter = nextFilter || "all";
    editingId = null;
    setFeedback("");

    if (mode === "local") {
      syncLocalState();
      render();
      return;
    }

    await runBusyTask("목록을 조회하는 중입니다...", async () => {
      try {
        await loadFromApi();
      } catch (err) {
        setFeedback(formatErrorMessage(err));
      }
    });
  }

  async function handleRunMigration(retryOnly) {
    if (!migrationManager || mode !== "api") return;
    await runBusyTask(
      retryOnly ? "실패한 로컬 항목을 재시도하는 중입니다..." : "로컬 할 일을 서버로 이전하는 중입니다...",
      async () => {
        try {
          if (retryOnly) {
            await migrationManager.retryFailedTodos();
          } else {
            await migrationManager.migrateTodos();
          }
          refreshMigrationStatus();
          await loadFromApi();
          setFeedback("");
        } catch (err) {
          refreshMigrationStatus();
          setFeedback(formatErrorMessage(err));
        }
      }
    );
  }

  async function initializeApp() {
    const resolved =
      window.AppConfig && typeof window.AppConfig.resolveConfig === "function"
        ? window.AppConfig.resolveConfig()
        : { API_BASE_URL: "" };

    if (!apiClient || !resolved.API_BASE_URL) {
      mode = "local";
      updateSourceBanner("API_BASE_URL 미설정 (기존 로컬 데이터 표시)");
      syncLocalState();
      render();
      return;
    }

    await runBusyTask("서버에서 할 일 목록을 불러오는 중입니다...", async () => {
      try {
        await loadFromApi();
        mode = "api";
        refreshMigrationStatus();
        updateSourceBanner("");
        setFeedback("");
      } catch (err) {
        mode = "local";
        updateSourceBanner("Backend 연결 실패 (기존 로컬 데이터 보호 표시)");
        setFeedback(formatErrorMessage(err));
        syncLocalState();
      }
    });
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    handleAddTodo();
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      handleFilterChange(btn.dataset.filter || "all");
    });
  });

  clearCompletedBtn.addEventListener("click", () => {
    handleClearCompleted();
  });

  if (retryConnectBtn) {
    retryConnectBtn.addEventListener("click", () => {
      initializeApp();
    });
  }

  if (migrateBtn) {
    migrateBtn.addEventListener("click", () => {
      handleRunMigration(false);
    });
  }

  if (retryMigrationBtn) {
    retryMigrationBtn.addEventListener("click", () => {
      handleRunMigration(true);
    });
  }

  initializeApp();
})();
