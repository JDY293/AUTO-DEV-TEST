package com.autodev.todo.dto;

import jakarta.validation.constraints.NotNull;

public record UpdateTodoCompletedRequest(
	@NotNull(message = "completed 값은 필수입니다.")
	Boolean completed
) {
}
