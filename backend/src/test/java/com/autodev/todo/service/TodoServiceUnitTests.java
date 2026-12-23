package com.autodev.todo.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.autodev.todo.domain.TodoCountsRow;
import com.autodev.todo.domain.TodoEntity;
import com.autodev.todo.dto.CreateTodoRequest;
import com.autodev.todo.dto.DeleteCompletedResponse;
import com.autodev.todo.dto.TodoListResponse;
import com.autodev.todo.dto.TodoResponse;
import com.autodev.todo.dto.UpdateTodoCompletedRequest;
import com.autodev.todo.dto.UpdateTodoRequest;
import com.autodev.todo.exception.ApiException;
import com.autodev.todo.exception.ErrorCode;
import com.autodev.todo.mapper.TodoMapper;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TodoServiceUnitTests {

	@Mock
	private TodoMapper todoMapper;

	private TodoService todoService;

	private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 24, 1, 0, 0);

	@BeforeEach
	void setUp() {
		todoService = new TodoService(todoMapper);
	}

	@Test
	void getTodosAllReturnsItemsAndCounts() {
		TodoEntity active = new TodoEntity(1L, "진행 중 항목", "N", NOW, NOW);
		TodoEntity done = new TodoEntity(2L, "완료 항목", "Y", NOW, NOW);
		when(todoMapper.selectTodos(null)).thenReturn(List.of(done, active));
		when(todoMapper.selectTodoCounts()).thenReturn(new TodoCountsRow(2L, 1L));

		TodoListResponse res = todoService.getTodos("all");

		assertEquals(2, res.items().size());
		assertEquals(2L, res.counts().total());
		assertEquals(1L, res.counts().active());
		assertEquals(1L, res.counts().completed());
		verify(todoMapper).selectTodos(null);
	}

	@Test
	void getTodosActivePassesNToMapper() {
		when(todoMapper.selectTodos("N")).thenReturn(List.of(new TodoEntity(1L, "진행", "N", NOW, NOW)));
		when(todoMapper.selectTodoCounts()).thenReturn(new TodoCountsRow(2L, 1L));

		TodoListResponse res = todoService.getTodos("active");

		assertEquals(1, res.items().size());
		assertFalse(res.items().get(0).completed());
		verify(todoMapper).selectTodos("N");
	}

	@Test
	void getTodosCompletedPassesYToMapper() {
		when(todoMapper.selectTodos("Y")).thenReturn(List.of(new TodoEntity(2L, "완료", "Y", NOW, NOW)));
		when(todoMapper.selectTodoCounts()).thenReturn(new TodoCountsRow(2L, 1L));

		TodoListResponse res = todoService.getTodos("completed");

		assertEquals(1, res.items().size());
		assertTrue(res.items().get(0).completed());
		verify(todoMapper).selectTodos("Y");
	}

	@Test
	void getTodosInvalidFilterThrowsInvalidFilter() {
		ApiException ex = assertThrows(ApiException.class, () -> todoService.getTodos("unknown"));
		assertEquals(ErrorCode.INVALID_FILTER, ex.getErrorCode());
	}

	@Test
	void getTodoByIdSuccessAndNotFoundAndInvalidId() {
		when(todoMapper.selectTodoById(10L)).thenReturn(new TodoEntity(10L, "단건", "N", NOW, NOW));
		TodoResponse found = todoService.getTodoById(10L);
		assertEquals(10L, found.id());
		assertEquals("단건", found.title());

		when(todoMapper.selectTodoById(999L)).thenReturn(null);
		ApiException notFound = assertThrows(ApiException.class, () -> todoService.getTodoById(999L));
		assertEquals(ErrorCode.TODO_NOT_FOUND, notFound.getErrorCode());

		ApiException invalid = assertThrows(ApiException.class, () -> todoService.getTodoById(0L));
		assertEquals(ErrorCode.INVALID_PARAMETER, invalid.getErrorCode());
	}

	@Test
	void createTodoTrimsTitleAndValidatesInput() {
		doAnswer(inv -> {
			TodoEntity e = inv.getArgument(0);
			e.setTodoId(11L);
			return 1;
		}).when(todoMapper).insertTodo(any(TodoEntity.class));
		when(todoMapper.selectTodoById(11L)).thenReturn(new TodoEntity(11L, "새 할 일", "N", NOW, NOW));

		TodoResponse created = todoService.createTodo(new CreateTodoRequest("  새 할 일  ", null), null);
		assertEquals(11L, created.id());
		assertEquals("새 할 일", created.title());
		assertFalse(created.completed());

		ApiException blankEx = assertThrows(
			ApiException.class,
			() -> todoService.createTodo(new CreateTodoRequest("   ", false), null)
		);
		assertEquals(ErrorCode.VALIDATION_ERROR, blankEx.getErrorCode());

		String overLimit = "a".repeat(501);
		ApiException sizeEx = assertThrows(
			ApiException.class,
			() -> todoService.createTodo(new CreateTodoRequest(overLimit, false), null)
		);
		assertEquals(ErrorCode.VALIDATION_ERROR, sizeEx.getErrorCode());
	}

	@Test
	void createTodoWithSameIdempotencyKeyAvoidsDuplicateInsert() {
		doAnswer(inv -> {
			TodoEntity e = inv.getArgument(0);
			e.setTodoId(21L);
			return 1;
		}).when(todoMapper).insertTodo(any(TodoEntity.class));
		when(todoMapper.selectTodoById(21L)).thenReturn(new TodoEntity(21L, "이관 항목", "Y", NOW, NOW));

		TodoResponse first = todoService.createTodo(new CreateTodoRequest("이관 항목", true), "migrate:local-1");
		TodoResponse second = todoService.createTodo(new CreateTodoRequest("이관 항목", true), "migrate:local-1");

		assertEquals(first.id(), second.id());
		verify(todoMapper, times(1)).insertTodo(any(TodoEntity.class));

		String longKey = "k".repeat(101);
		ApiException keyEx = assertThrows(
			ApiException.class,
			() -> todoService.createTodo(new CreateTodoRequest("정상", false), longKey)
		);
		assertEquals(ErrorCode.INVALID_PARAMETER, keyEx.getErrorCode());
	}

	@Test
	void updateTodoTitleSuccessAndNotFound() {
		when(todoMapper.updateTodoTitle(1L, "수정 제목")).thenReturn(1);
		when(todoMapper.selectTodoById(1L)).thenReturn(new TodoEntity(1L, "수정 제목", "N", NOW, NOW));

		TodoResponse updated = todoService.updateTodoTitle(1L, new UpdateTodoRequest("  수정 제목 "));
		assertEquals("수정 제목", updated.title());

		when(todoMapper.updateTodoTitle(99L, "없는 항목")).thenReturn(0);
		ApiException ex = assertThrows(
			ApiException.class,
			() -> todoService.updateTodoTitle(99L, new UpdateTodoRequest("없는 항목"))
		);
		assertEquals(ErrorCode.TODO_NOT_FOUND, ex.getErrorCode());
	}

	@Test
	void updateTodoCompletedSuccessAndValidationAndNotFound() {
		when(todoMapper.updateTodoCompleted(1L, "Y")).thenReturn(1);
		when(todoMapper.selectTodoById(1L)).thenReturn(new TodoEntity(1L, "항목", "Y", NOW, NOW));

		TodoResponse updated = todoService.updateTodoCompleted(1L, new UpdateTodoCompletedRequest(true));
		assertTrue(updated.completed());

		ApiException nullEx = assertThrows(
			ApiException.class,
			() -> todoService.updateTodoCompleted(1L, new UpdateTodoCompletedRequest(null))
		);
		assertEquals(ErrorCode.VALIDATION_ERROR, nullEx.getErrorCode());

		when(todoMapper.updateTodoCompleted(99L, "N")).thenReturn(0);
		ApiException notFound = assertThrows(
			ApiException.class,
			() -> todoService.updateTodoCompleted(99L, new UpdateTodoCompletedRequest(false))
		);
		assertEquals(ErrorCode.TODO_NOT_FOUND, notFound.getErrorCode());
	}

	@Test
	void deleteTodoAndDeleteCompletedTodos() {
		when(todoMapper.deleteTodoById(1L)).thenReturn(1);
		todoService.deleteTodo(1L);
		verify(todoMapper).deleteTodoById(1L);

		when(todoMapper.deleteTodoById(99L)).thenReturn(0);
		ApiException notFound = assertThrows(ApiException.class, () -> todoService.deleteTodo(99L));
		assertEquals(ErrorCode.TODO_NOT_FOUND, notFound.getErrorCode());

		when(todoMapper.deleteCompletedTodos()).thenReturn(3);
		DeleteCompletedResponse deleted = todoService.deleteCompletedTodos();
		assertEquals(3, deleted.deletedCount());
	}
}
