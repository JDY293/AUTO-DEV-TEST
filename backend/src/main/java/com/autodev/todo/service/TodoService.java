package com.autodev.todo.service;

import com.autodev.todo.domain.TodoCountsRow;
import com.autodev.todo.domain.TodoEntity;
import com.autodev.todo.dto.CreateTodoRequest;
import com.autodev.todo.dto.DeleteCompletedResponse;
import com.autodev.todo.dto.TodoCountsResponse;
import com.autodev.todo.dto.TodoListResponse;
import com.autodev.todo.dto.TodoResponse;
import com.autodev.todo.dto.UpdateTodoCompletedRequest;
import com.autodev.todo.dto.UpdateTodoRequest;
import com.autodev.todo.exception.ApiException;
import com.autodev.todo.exception.ErrorCode;
import com.autodev.todo.mapper.TodoMapper;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(prefix = "app.todo-api", name = "enabled", havingValue = "true")
public class TodoService {

	private static final int MAX_TITLE_LENGTH = 500;
	private static final int MAX_IDEMPOTENCY_KEY_LENGTH = 100;

	private final TodoMapper todoMapper;
	private final Map<String, Long> idempotencyIndex = new ConcurrentHashMap<>();

	public TodoService(TodoMapper todoMapper) {
		this.todoMapper = todoMapper;
	}

	@Transactional(readOnly = true)
	public TodoListResponse getTodos(String filter) {
		String completedYn = resolveFilterToCompletedYn(filter);
		List<TodoResponse> items = todoMapper.selectTodos(completedYn).stream()
			.map(TodoResponse::from)
			.toList();
		TodoCountsResponse counts = getTodoCounts();
		return new TodoListResponse(items, counts);
	}

	@Transactional(readOnly = true)
	public TodoCountsResponse getTodoCounts() {
		TodoCountsRow row = todoMapper.selectTodoCounts();
		long total = row != null ? row.getTotal() : 0L;
		long completed = row != null ? row.getCompleted() : 0L;
		long active = Math.max(0L, total - completed);
		return new TodoCountsResponse(total, active, completed);
	}

	@Transactional(readOnly = true)
	public TodoResponse getTodoById(Long id) {
		validateTodoId(id);
		TodoEntity entity = todoMapper.selectTodoById(id);
		if (entity == null) {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}
		return TodoResponse.from(entity);
	}

	@Transactional
	public TodoResponse createTodo(CreateTodoRequest request, String idempotencyKey) {
		if (request == null) {
			throw new ApiException(ErrorCode.VALIDATION_ERROR, "요청 본문이 비어 있습니다.");
		}
		String cleanTitle = normalizeAndValidateTitle(request.title());
		String normalizedKey = normalizeIdempotencyKey(idempotencyKey);

		if (normalizedKey != null) {
			Long existingId = idempotencyIndex.get(normalizedKey);
			if (existingId != null) {
				TodoEntity existing = todoMapper.selectTodoById(existingId);
				if (existing != null) {
					return TodoResponse.from(existing);
				}
				idempotencyIndex.remove(normalizedKey, existingId);
			}
		}

		TodoEntity entity = new TodoEntity();
		entity.setTodoTitle(cleanTitle);
		entity.setCompletedYn(Boolean.TRUE.equals(request.completed()) ? "Y" : "N");

		int inserted = todoMapper.insertTodo(entity);
		if (inserted != 1 || entity.getTodoId() == null) {
			throw new ApiException(ErrorCode.INTERNAL_SERVER_ERROR, "할 일을 저장하지 못했습니다.");
		}

		TodoEntity saved = todoMapper.selectTodoById(entity.getTodoId());
		if (saved == null) {
			throw new ApiException(ErrorCode.INTERNAL_SERVER_ERROR, "저장된 할 일을 조회하지 못했습니다.");
		}

		if (normalizedKey != null) {
			idempotencyIndex.putIfAbsent(normalizedKey, saved.getTodoId());
		}

		return TodoResponse.from(saved);
	}

	@Transactional
	public TodoResponse updateTodoTitle(Long id, UpdateTodoRequest request) {
		validateTodoId(id);
		if (request == null) {
			throw new ApiException(ErrorCode.VALIDATION_ERROR, "요청 본문이 비어 있습니다.");
		}
		String cleanTitle = normalizeAndValidateTitle(request.title());

		int updated = todoMapper.updateTodoTitle(id, cleanTitle);
		if (updated == 0) {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}

		TodoEntity entity = todoMapper.selectTodoById(id);
		if (entity == null) {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}
		return TodoResponse.from(entity);
	}

	@Transactional
	public TodoResponse updateTodoCompleted(Long id, UpdateTodoCompletedRequest request) {
		validateTodoId(id);
		if (request == null || request.completed() == null) {
			throw new ApiException(ErrorCode.VALIDATION_ERROR, "completed 값은 필수입니다.");
		}
		String completedYn = Boolean.TRUE.equals(request.completed()) ? "Y" : "N";

		int updated = todoMapper.updateTodoCompleted(id, completedYn);
		if (updated == 0) {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}

		TodoEntity entity = todoMapper.selectTodoById(id);
		if (entity == null) {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}
		return TodoResponse.from(entity);
	}

	@Transactional
	public void deleteTodo(Long id) {
		validateTodoId(id);
		int deleted = todoMapper.deleteTodoById(id);
		if (deleted == 0) {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}
	}

	@Transactional
	public DeleteCompletedResponse deleteCompletedTodos() {
		int deletedCount = todoMapper.deleteCompletedTodos();
		return new DeleteCompletedResponse(deletedCount);
	}

	private void validateTodoId(Long id) {
		if (id == null || id <= 0L) {
			throw new ApiException(ErrorCode.INVALID_PARAMETER, "유효한 양의 정수 ID가 필요합니다.");
		}
	}

	private String normalizeAndValidateTitle(String rawTitle) {
		if (rawTitle == null) {
			throw new ApiException(ErrorCode.VALIDATION_ERROR, "할 일 제목은 1자 이상 입력해야 합니다.");
		}
		String trimmed = rawTitle.trim();
		if (trimmed.isEmpty() || trimmed.length() > MAX_TITLE_LENGTH) {
			throw new ApiException(
				ErrorCode.VALIDATION_ERROR,
				"할 일 제목은 1자 이상 " + MAX_TITLE_LENGTH + "자 이하로 입력해야 합니다."
			);
		}
		return trimmed;
	}

	private String normalizeIdempotencyKey(String key) {
		if (key == null) {
			return null;
		}
		String trimmed = key.trim();
		if (trimmed.isEmpty()) {
			return null;
		}
		if (trimmed.length() > MAX_IDEMPOTENCY_KEY_LENGTH) {
			throw new ApiException(
				ErrorCode.INVALID_PARAMETER,
				"Idempotency-Key는 " + MAX_IDEMPOTENCY_KEY_LENGTH + "자 이하여야 합니다."
			);
		}
		return trimmed;
	}

	private String resolveFilterToCompletedYn(String filter) {
		if (filter == null || filter.isBlank()) {
			return null;
		}
		return switch (filter.trim().toLowerCase(Locale.ROOT)) {
			case "all" -> null;
			case "active" -> "N";
			case "completed" -> "Y";
			default -> throw new ApiException(ErrorCode.INVALID_FILTER);
		};
	}
}
