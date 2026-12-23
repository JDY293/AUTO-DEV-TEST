package com.autodev.todo.exception;

import java.time.Instant;
import java.util.List;

public record ErrorResponse(
	String timestamp,
	int status,
	String code,
	String message,
	String path,
	List<FieldErrorDetail> fieldErrors
) {

	public static ErrorResponse of(ErrorCode errorCode, String message, String path, List<FieldErrorDetail> fieldErrors) {
		return new ErrorResponse(
			Instant.now().toString(),
			errorCode.getStatus(),
			errorCode.name(),
			message != null && !message.isBlank() ? message : errorCode.getDefaultMessage(),
			path != null ? path : "",
			fieldErrors != null ? List.copyOf(fieldErrors) : List.of()
		);
	}

	public static ErrorResponse of(ErrorCode errorCode, String message, String path) {
		return of(errorCode, message, path, List.of());
	}
}
