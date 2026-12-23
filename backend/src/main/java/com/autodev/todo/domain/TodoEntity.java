package com.autodev.todo.domain;

import java.time.LocalDateTime;

public class TodoEntity {

	private Long todoId;
	private String todoTitle;
	private String completedYn;
	private LocalDateTime regDtm;
	private LocalDateTime updDtm;

	public TodoEntity() {
	}

	public TodoEntity(Long todoId, String todoTitle, String completedYn, LocalDateTime regDtm, LocalDateTime updDtm) {
		this.todoId = todoId;
		this.todoTitle = todoTitle;
		this.completedYn = completedYn;
		this.regDtm = regDtm;
		this.updDtm = updDtm;
	}

	public Long getTodoId() {
		return todoId;
	}

	public void setTodoId(Long todoId) {
		this.todoId = todoId;
	}

	public String getTodoTitle() {
		return todoTitle;
	}

	public void setTodoTitle(String todoTitle) {
		this.todoTitle = todoTitle;
	}

	public String getCompletedYn() {
		return completedYn;
	}

	public void setCompletedYn(String completedYn) {
		this.completedYn = completedYn;
	}

	public LocalDateTime getRegDtm() {
		return regDtm;
	}

	public void setRegDtm(LocalDateTime regDtm) {
		this.regDtm = regDtm;
	}

	public LocalDateTime getUpdDtm() {
		return updDtm;
	}

	public void setUpdDtm(LocalDateTime updDtm) {
		this.updDtm = updDtm;
	}
}
