package com.autodev.todo.dto;

import java.util.List;

public record TodoListResponse(
	List<TodoResponse> items,
	TodoCountsResponse counts
) {
}
