package com.autodev.todo.dto;

import com.autodev.todo.domain.TodoEntity;
import java.time.LocalDateTime;
import java.time.ZoneId;

public record TodoResponse(
	Long id,
	String title,
	boolean completed,
	String createdAt,
	String updatedAt
) {

	public static TodoResponse from(TodoEntity entity) {
		ZoneId zone = ZoneId.systemDefault();
		return new TodoResponse(
			entity.getTodoId(),
			entity.getTodoTitle(),
			"Y".equalsIgnoreCase(entity.getCompletedYn()),
			formatTimestamp(entity.getRegDtm(), zone),
			formatTimestamp(entity.getUpdDtm(), zone)
		);
	}

	private static String formatTimestamp(LocalDateTime dateTime, ZoneId zone) {
		if (dateTime == null) {
			return null;
		}
		return dateTime.atZone(zone).toOffsetDateTime().toString();
	}
}
