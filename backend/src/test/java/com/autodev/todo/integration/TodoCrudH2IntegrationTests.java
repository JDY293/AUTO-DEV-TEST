package com.autodev.todo.integration;

import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.autodev.todo.domain.TodoEntity;
import com.autodev.todo.mapper.TodoMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Tag("h2-integration")
class TodoCrudH2IntegrationTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private TodoMapper todoMapper;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@BeforeEach
	void cleanTable() {
		jdbcTemplate.execute("DELETE FROM TB_TODO");
	}

	@Test
	void myBatisXmlMapperExecutesAgainstH2OracleModeSchema() {
		TodoEntity entity = new TodoEntity();
		entity.setTodoTitle("MyBatis XML 직접 검증");
		entity.setCompletedYn("N");

		int inserted = todoMapper.insertTodo(entity);
		assertEquals(1, inserted);
		assertNotNull(entity.getTodoId());

		TodoEntity fetched = todoMapper.selectTodoById(entity.getTodoId());
		assertNotNull(fetched);
		assertEquals("MyBatis XML 직접 검증", fetched.getTodoTitle());
		assertEquals("N", fetched.getCompletedYn());
		assertNotNull(fetched.getRegDtm());
		assertNotNull(fetched.getUpdDtm());

		assertEquals(1, todoMapper.updateTodoTitle(entity.getTodoId(), "XML 제목 수정"));
		assertEquals(1, todoMapper.updateTodoCompleted(entity.getTodoId(), "Y"));
		assertEquals(1, todoMapper.selectTodos("Y").size());
		assertEquals(0, todoMapper.selectTodos("N").size());

		assertEquals(1, todoMapper.deleteCompletedTodos());
		assertNull(todoMapper.selectTodoById(entity.getTodoId()));
	}

	@Test
	void fullCrudLifecycleAndFiltersWorkEndToEndOnH2() throws Exception {
		// 1. Register 3 todos via POST /api/todos
		Long id1 = createTodoViaApi("첫 번째 할 일", false, null);
		Long id2 = createTodoViaApi("두 번째 할 일", false, null);
		Long id3 = createTodoViaApi("세 번째 할 일", true, null);

		// 2. GET /api/todos (all)
		mockMvc.perform(get("/api/todos"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(3))
			.andExpect(jsonPath("$.counts.total").value(3))
			.andExpect(jsonPath("$.counts.active").value(2))
			.andExpect(jsonPath("$.counts.completed").value(1));

		// 3. GET /api/todos/{id}
		mockMvc.perform(get("/api/todos/{id}", id1))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(id1))
			.andExpect(jsonPath("$.title").value("첫 번째 할 일"))
			.andExpect(jsonPath("$.completed").value(false));

		// 4. Filter active & completed
		mockMvc.perform(get("/api/todos").param("filter", "active"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(2));

		mockMvc.perform(get("/api/todos").param("filter", "completed"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].id").value(id3));

		// 5. PUT /api/todos/{id} title update
		mockMvc.perform(put("/api/todos/{id}", id1)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\":\"첫 번째 할 일 (수정)\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.title").value("첫 번째 할 일 (수정)"))
			.andExpect(jsonPath("$.completed").value(false));

		// 6. PATCH /api/todos/{id}/complete
		mockMvc.perform(patch("/api/todos/{id}/complete", id1)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"completed\":true}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.completed").value(true));

		// 7. DELETE /api/todos/{id}
		mockMvc.perform(delete("/api/todos/{id}", id2))
			.andExpect(status().isNoContent());

		mockMvc.perform(get("/api/todos/{id}", id2))
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("TODO_NOT_FOUND"));

		// 8. DELETE /api/todos/completed (should delete id1 and id3 -> 2 items)
		mockMvc.perform(delete("/api/todos/completed"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.deletedCount").value(2));

		// 9. Verify empty list after deletions
		mockMvc.perform(get("/api/todos"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(0))
			.andExpect(jsonPath("$.counts.total").value(0));
	}

	@Test
	void idempotencyKeyPreventsDuplicatePostCreation() throws Exception {
		Long firstId = createTodoViaApi("중복 방지 테스트", false, "idem-h2-001");
		Long secondId = createTodoViaApi("중복 방지 테스트", false, "idem-h2-001");

		assertEquals(firstId, secondId);
		mockMvc.perform(get("/api/todos"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.counts.total").value(1));
	}

	@Test
	void validationAndErrorCasesReturnExpectedStatusAndCodes() throws Exception {
		// Blank title on POST -> 400 VALIDATION_ERROR
		mockMvc.perform(post("/api/todos")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\":\"   \"}"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

		// Missing completed on PATCH -> 400 VALIDATION_ERROR
		Long id = createTodoViaApi("패치 검증 대상", false, null);
		mockMvc.perform(patch("/api/todos/{id}/complete", id)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{}"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

		// Invalid filter -> 400 INVALID_FILTER
		mockMvc.perform(get("/api/todos").param("filter", "invalid-value"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_FILTER"));

		// Non-existent ID -> 404 TODO_NOT_FOUND
		mockMvc.perform(get("/api/todos/999999"))
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("TODO_NOT_FOUND"));

		// Non-positive ID -> 400 INVALID_PARAMETER
		mockMvc.perform(get("/api/todos/0"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));
	}

	private Long createTodoViaApi(String title, boolean completed, String idempotencyKey) throws Exception {
		var req = post("/api/todos")
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"title\":\"" + title + "\",\"completed\":" + completed + "}");
		if (idempotencyKey != null) {
			req = req.header("Idempotency-Key", idempotencyKey);
		}
		MvcResult result = mockMvc.perform(req)
			.andExpect(status().isCreated())
			.andExpect(header().string("Location", matchesPattern("/api/todos/\\d+")))
			.andReturn();

		String body = result.getResponse().getContentAsString();
		String idStr = body.replaceAll(".*\"id\"\\s*:\\s*(\\d+).*", "$1");
		Long id = Long.parseLong(idStr);
		assertEquals("/api/todos/" + id, result.getResponse().getHeader("Location"));
		return id;
	}
}
