(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TodoStore = factory();
  }
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const STORAGE_KEY = "auto-dev-test.todos.v1";

  function createId() {
    return "todo-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function sanitizeTitle(title) {
    if (typeof title !== "string") return "";
    return title.trim();
  }

  function createStore(storage) {
    const backend =
      storage ||
      (typeof window !== "undefined" && window.localStorage ? window.localStorage : null);

    let todos = loadFromStorage();

    function loadFromStorage() {
      if (!backend || typeof backend.getItem !== "function") {
        return [];
      }
      try {
        const raw = backend.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
          .filter((item) => item && typeof item.id === "string" && typeof item.title === "string")
          .map((item) => ({
            id: item.id,
            title: sanitizeTitle(item.title),
            completed: Boolean(item.completed),
            createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
            updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString()
          }))
          .filter((item) => item.title.length > 0);
      } catch (_) {
        return [];
      }
    }

    function persist() {
      if (!backend || typeof backend.setItem !== "function") {
        return;
      }
      backend.setItem(STORAGE_KEY, JSON.stringify(todos));
    }

    function addTodo(title) {
      const clean = sanitizeTitle(title);
      if (!clean) {
        throw new Error("할 일 내용을 입력해 주세요.");
      }
      const now = new Date().toISOString();
      const item = {
        id: createId(),
        title: clean,
        completed: false,
        createdAt: now,
        updatedAt: now
      };
      todos = [item, ...todos];
      persist();
      return { ...item };
    }

    function updateTodo(id, newTitle) {
      const clean = sanitizeTitle(newTitle);
      if (!clean) {
        throw new Error("수정할 할 일 내용은 비어 있을 수 없습니다.");
      }
      const idx = todos.findIndex((t) => t.id === id);
      if (idx === -1) {
        throw new Error("수정할 할 일을 찾을 수 없습니다.");
      }
      const updated = {
        ...todos[idx],
        title: clean,
        updatedAt: new Date().toISOString()
      };
      todos = todos.map((t, i) => (i === idx ? updated : t));
      persist();
      return { ...updated };
    }

    function deleteTodo(id) {
      const before = todos.length;
      todos = todos.filter((t) => t.id !== id);
      const removed = todos.length !== before;
      if (removed) {
        persist();
      }
      return removed;
    }

    function toggleTodo(id) {
      const idx = todos.findIndex((t) => t.id === id);
      if (idx === -1) {
        throw new Error("상태를 변경할 할 일을 찾을 수 없습니다.");
      }
      const updated = {
        ...todos[idx],
        completed: !todos[idx].completed,
        updatedAt: new Date().toISOString()
      };
      todos = todos.map((t, i) => (i === idx ? updated : t));
      persist();
      return { ...updated };
    }

    function clearCompleted() {
      const before = todos.length;
      todos = todos.filter((t) => !t.completed);
      const removedCount = before - todos.length;
      if (removedCount > 0) {
        persist();
      }
      return removedCount;
    }

    function filterTodos(filter) {
      if (filter === "active") {
        return todos.filter((t) => !t.completed).map((t) => ({ ...t }));
      }
      if (filter === "completed") {
        return todos.filter((t) => t.completed).map((t) => ({ ...t }));
      }
      return todos.map((t) => ({ ...t }));
    }

    function getCounts() {
      const total = todos.length;
      const completed = todos.filter((t) => t.completed).length;
      return {
        total,
        active: total - completed,
        completed
      };
    }

    function reload() {
      todos = loadFromStorage();
      return filterTodos("all");
    }

    return {
      STORAGE_KEY,
      addTodo,
      updateTodo,
      deleteTodo,
      toggleTodo,
      clearCompleted,
      filterTodos,
      getCounts,
      reload
    };
  }

  return {
    STORAGE_KEY,
    createStore
  };
});
