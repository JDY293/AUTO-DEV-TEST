package com.autodev.todo.domain;

public class TodoCountsRow {

	private long total;
	private long completed;

	public TodoCountsRow() {
	}

	public TodoCountsRow(long total, long completed) {
		this.total = total;
		this.completed = completed;
	}

	public long getTotal() {
		return total;
	}

	public void setTotal(long total) {
		this.total = total;
	}

	public long getCompleted() {
		return completed;
	}

	public void setCompleted(long completed) {
		this.completed = completed;
	}
}
