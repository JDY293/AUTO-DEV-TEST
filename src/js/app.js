(function () {
  "use strict";

  if (typeof window === "undefined" || !window.TodoStore) {
    return;
  }

  const store = window.TodoStore.createStore(window.localStorage);
  let currentFilter = "all";
  let editingId = null;

  const formEl = document.getElementById("todo-form");
  const inputEl = document.getElementById("todo-input");
  const feedbackEl = document.getElementById("form-feedback");
  const listEl = document.getElementById("todo-list");
  const emptyEl = document.getElementById("empty-state");
  const filterBtns = Array.from(document.querySelectorAll(".filter-btn"));
  const clearCompletedBtn = document.getElementById("clear-completed-btn");
  const countAllEl = document.getElementById("count-all");
  const countActiveEl = document.getElementById("count-active");
  const countCompletedEl = document.getElementById("count-completed");

  function setFeedback(message) {
    feedbackEl.textContent = message || "";
  }

  function render() {
    const counts = store.getCounts();
    countAllEl.textContent = String(counts.total);
    countActiveEl.textContent = String(counts.active);
    countCompletedEl.textContent = String(counts.completed);
    clearCompletedBtn.hidden = counts.completed === 0;

    filterBtns.forEach((btn) => {
      const active = btn.dataset.filter === currentFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const visible = store.filterTodos(currentFilter);
    listEl.innerHTML = "";

    if (visible.length === 0) {
      emptyEl.hidden = false;
      if (currentFilter === "active") {
        emptyEl.textContent = "진행 중인 할 일이 없습니다.";
      } else if (currentFilter === "completed") {
        emptyEl.textContent = "완료된 할 일이 없습니다.";
      } else {
        emptyEl.textContent = "등록된 할 일이 없습니다. 첫 할 일을 추가해 보세요.";
      }
      return;
    }

    emptyEl.hidden = true;

    visible.forEach((todo) => {
      const li = document.createElement("li");
      li.className = "todo-item" + (todo.completed ? " completed" : "");
      li.dataset.id = todo.id;

      const mainDiv = document.createElement("div");
      mainDiv.className = "todo-main";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "todo-checkbox";
      checkbox.checked = todo.completed;
      checkbox.setAttribute("aria-label", `${todo.title} 완료 상태 변경`);
      checkbox.addEventListener("change", () => {
        store.toggleTodo(todo.id);
        setFeedback("");
        render();
      });

      mainDiv.appendChild(checkbox);

      const actionsDiv = document.createElement("div");
      actionsDiv.className = "todo-actions";

      if (editingId === todo.id) {
        const editInput = document.createElement("input");
        editInput.type = "text";
        editInput.className = "edit-input";
        editInput.value = todo.title;
        editInput.maxLength = 120;
        editInput.setAttribute("aria-label", "할 일 수정 입력");

        const commitEdit = () => {
          try {
            store.updateTodo(todo.id, editInput.value);
            editingId = null;
            setFeedback("");
            render();
          } catch (err) {
            setFeedback(err.message);
            editInput.focus();
          }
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
        saveBtn.addEventListener("click", commitEdit);

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-ghost";
        cancelBtn.textContent = "취소";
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
        editBtn.addEventListener("click", () => {
          editingId = todo.id;
          setFeedback("");
          render();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger";
        delBtn.textContent = "삭제";
        delBtn.addEventListener("click", () => {
          store.deleteTodo(todo.id);
          if (editingId === todo.id) {
            editingId = null;
          }
          setFeedback("");
          render();
        });

        actionsDiv.appendChild(editBtn);
        actionsDiv.appendChild(delBtn);
      }

      li.appendChild(mainDiv);
      li.appendChild(actionsDiv);
      listEl.appendChild(li);
    });
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      store.addTodo(inputEl.value);
      inputEl.value = "";
      setFeedback("");
      render();
      inputEl.focus();
    } catch (err) {
      setFeedback(err.message);
      inputEl.focus();
    }
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentFilter = btn.dataset.filter || "all";
      editingId = null;
      setFeedback("");
      render();
    });
  });

  clearCompletedBtn.addEventListener("click", () => {
    store.clearCompleted();
    editingId = null;
    setFeedback("");
    render();
  });

  render();
})();
