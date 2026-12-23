package com.autodev.todo.exception;

public record FieldErrorDetail(
	String field,
	String reason
) {
}
