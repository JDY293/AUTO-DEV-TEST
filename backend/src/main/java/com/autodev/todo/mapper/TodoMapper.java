package com.autodev.todo.mapper;

import com.autodev.todo.domain.TodoCountsRow;
import com.autodev.todo.domain.TodoEntity;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface TodoMapper {

	List<TodoEntity> selectTodos(@Param("completedYn") String completedYn);

	TodoCountsRow selectTodoCounts();

	TodoEntity selectTodoById(@Param("todoId") Long todoId);

	int insertTodo(TodoEntity entity);

	int updateTodoTitle(@Param("todoId") Long todoId, @Param("todoTitle") String todoTitle);

	int updateTodoCompleted(@Param("todoId") Long todoId, @Param("completedYn") String completedYn);

	int deleteTodoById(@Param("todoId") Long todoId);

	int deleteCompletedTodos();
}
