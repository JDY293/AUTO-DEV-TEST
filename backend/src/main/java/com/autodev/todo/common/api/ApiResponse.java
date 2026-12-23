package com.autodev.todo.common.api;

import java.time.Instant;

public record ApiResponse<T>(
	boolean success,
	T data,
	String timestamp
) {

	public static <T> ApiResponse<T> ok(T data) {
		return new ApiResponse<>(true, data, Instant.now().toString());
	}
}
