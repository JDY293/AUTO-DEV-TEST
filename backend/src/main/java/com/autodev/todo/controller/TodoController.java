package com.autodev.todo.controller;

import com.autodev.todo.dto.CreateTodoRequest;
import com.autodev.todo.dto.DeleteCompletedResponse;
import com.autodev.todo.dto.TodoListResponse;
import com.autodev.todo.dto.TodoResponse;
import com.autodev.todo.dto.UpdateTodoCompletedRequest;
import com.autodev.todo.dto.UpdateTodoRequest;
import com.autodev.todo.service.TodoService;
import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/todos")
@ConditionalOnProperty(prefix = "app.todo-api", name = "enabled", havingValue = "true")
public class TodoController {

	private final TodoService todoService;

	public TodoController(TodoService todoService) {
		this.todoService = todoService;
	}

	@GetMapping
	public ResponseEntity<TodoListResponse> listTodos(
		@RequestParam(name = "filter", required = false) String filter
	) {
		return ResponseEntity.ok(todoService.getTodos(filter));
	}

	@GetMapping("/{id}")
	public ResponseEntity<TodoResponse> findTodo(@PathVariable("id") Long id) {
		return ResponseEntity.ok(todoService.getTodoById(id));
	}

	@PostMapping
	public ResponseEntity<TodoResponse> createTodo(
		@Valid @RequestBody CreateTodoRequest request,
		@RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey
	) {
		TodoResponse created = todoService.createTodo(request, idempotencyKey);
		URI location = URI.create("/api/todos/" + created.id());
		return ResponseEntity.created(location).body(created);
	}

	@PutMapping("/{id}")
	public ResponseEntity<TodoResponse> updateTodoTitle(
		@PathVariable("id") Long id,
		@Valid @RequestBody UpdateTodoRequest request
	) {
		return ResponseEntity.ok(todoService.updateTodoTitle(id, request));
	}

	@PatchMapping("/{id}/complete")
	public ResponseEntity<TodoResponse> updateTodoCompleted(
		@PathVariable("id") Long id,
		@Valid @RequestBody UpdateTodoCompletedRequest request
	) {
		return ResponseEntity.ok(todoService.updateTodoCompleted(id, request));
	}

	@DeleteMapping("/{id}")
	public ResponseEntity<Void> deleteTodo(@PathVariable("id") Long id) {
		todoService.deleteTodo(id);
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping("/completed")
	public ResponseEntity<DeleteCompletedResponse> deleteCompletedTodos() {
		return ResponseEntity.ok(todoService.deleteCompletedTodos());
	}
}
