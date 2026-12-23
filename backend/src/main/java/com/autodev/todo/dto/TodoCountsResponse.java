package com.autodev.todo.dto;

public record TodoCountsResponse(
	long total,
	long active,
	long completed
) {
}
