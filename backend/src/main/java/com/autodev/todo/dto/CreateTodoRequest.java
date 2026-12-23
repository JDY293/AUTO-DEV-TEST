package com.autodev.todo.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateTodoRequest(
	@NotBlank(message = "할 일 제목은 1자 이상 입력해야 합니다.")
	@Size(max = 500, message = "할 일 제목은 500자 이하로 입력해야 합니다.")
	String title,
	Boolean completed
) {
}
