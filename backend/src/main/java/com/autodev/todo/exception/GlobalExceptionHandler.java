package com.autodev.todo.exception;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
public class GlobalExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<ErrorResponse> handleMethodArgumentNotValid(
		MethodArgumentNotValidException ex,
		HttpServletRequest request
	) {
		List<FieldErrorDetail> fieldErrors = ex.getBindingResult().getFieldErrors().stream()
			.map(err -> new FieldErrorDetail(
				err.getField(),
				err.getDefaultMessage() != null ? err.getDefaultMessage() : "invalid value"
			))
			.toList();

		ErrorResponse body = ErrorResponse.of(
			ErrorCode.VALIDATION_ERROR,
			ErrorCode.VALIDATION_ERROR.getDefaultMessage(),
			request.getRequestURI(),
			fieldErrors
		);
		return ResponseEntity.status(ErrorCode.VALIDATION_ERROR.getHttpStatus()).body(body);
	}

	@ExceptionHandler(ConstraintViolationException.class)
	public ResponseEntity<ErrorResponse> handleConstraintViolation(
		ConstraintViolationException ex,
		HttpServletRequest request
	) {
		List<FieldErrorDetail> fieldErrors = ex.getConstraintViolations().stream()
			.map(v -> new FieldErrorDetail(
				v.getPropertyPath() != null ? v.getPropertyPath().toString() : "",
				v.getMessage() != null ? v.getMessage() : "invalid value"
			))
			.toList();

		ErrorResponse body = ErrorResponse.of(
			ErrorCode.VALIDATION_ERROR,
			ErrorCode.VALIDATION_ERROR.getDefaultMessage(),
			request.getRequestURI(),
			fieldErrors
		);
		return ResponseEntity.status(ErrorCode.VALIDATION_ERROR.getHttpStatus()).body(body);
	}

	@ExceptionHandler(HttpMessageNotReadableException.class)
	public ResponseEntity<ErrorResponse> handleUnreadableMessage(
		HttpMessageNotReadableException ex,
		HttpServletRequest request
	) {
		ErrorResponse body = ErrorResponse.of(
			ErrorCode.VALIDATION_ERROR,
			"요청 본문(JSON) 형식이 올바르지 않습니다.",
			request.getRequestURI()
		);
		return ResponseEntity.status(ErrorCode.VALIDATION_ERROR.getHttpStatus()).body(body);
	}

	@ExceptionHandler(MethodArgumentTypeMismatchException.class)
	public ResponseEntity<ErrorResponse> handleTypeMismatch(
		MethodArgumentTypeMismatchException ex,
		HttpServletRequest request
	) {
		String field = ex.getName() != null ? ex.getName() : "parameter";
		ErrorResponse body = ErrorResponse.of(
			ErrorCode.INVALID_PARAMETER,
			ErrorCode.INVALID_PARAMETER.getDefaultMessage(),
			request.getRequestURI(),
			List.of(new FieldErrorDetail(field, "invalid type"))
		);
		return ResponseEntity.status(ErrorCode.INVALID_PARAMETER.getHttpStatus()).body(body);
	}

	@ExceptionHandler(ApiException.class)
	public ResponseEntity<ErrorResponse> handleApiException(
		ApiException ex,
		HttpServletRequest request
	) {
		ErrorCode code = ex.getErrorCode();
		ErrorResponse body = ErrorResponse.of(code, ex.getMessage(), request.getRequestURI());
		return ResponseEntity.status(code.getHttpStatus()).body(body);
	}

	@ExceptionHandler(Exception.class)
	public ResponseEntity<ErrorResponse> handleUnexpectedException(
		Exception ex,
		HttpServletRequest request
	) {
		log.error("Unhandled exception on path={}", request.getRequestURI(), ex);
		ErrorResponse body = ErrorResponse.of(
			ErrorCode.INTERNAL_SERVER_ERROR,
			ErrorCode.INTERNAL_SERVER_ERROR.getDefaultMessage(),
			request.getRequestURI()
		);
		return ResponseEntity.status(ErrorCode.INTERNAL_SERVER_ERROR.getHttpStatus()).body(body);
	}
}
