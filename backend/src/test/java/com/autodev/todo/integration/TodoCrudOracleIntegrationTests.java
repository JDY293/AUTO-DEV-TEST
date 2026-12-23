package com.autodev.todo.integration;

import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.autodev.todo.mapper.TodoMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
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
@ActiveProfiles("oracle")
@Tag("oracle")
class TodoCrudOracleIntegrationTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private TodoMapper todoMapper;

	@Autowired
	private JdbcTemplate jdbcTemplate;

	private String runPrefix;
	private List<Long> createdTodoIds;

	@BeforeEach
	void setUp() {
		String shortId = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		runPrefix = "__ORACLE_IT_" + shortId + "__ ";
		createdTodoIds = new ArrayList<>();
	}

	@AfterEach
	void cleanUpTestRowsOnly() {
		if (createdTodoIds != null) {
			for (Long id : createdTodoIds) {
				try {
					todoMapper.deleteTodoById(id);
				} catch (Exception ignored) {
					// Continue cleaning remaining tracked IDs and prefix-matched rows.
				}
			}
		}
		if (runPrefix != null && !runPrefix.isBlank()) {
			String escapedPattern = escapeLikePattern(runPrefix) + "%";
			jdbcTemplate.update(
				"DELETE FROM TB_TODO WHERE TODO_TITLE LIKE ? ESCAPE '\\'",
				escapedPattern
			);
		}
	}

	@Test
	void oracleConnectionAndListTodosWork() throws Exception {
		Integer ping = jdbcTemplate.queryForObject("SELECT 1 FROM DUAL", Integer.class);
		assertEquals(1, ping);

		String serviceName = jdbcTemplate.queryForObject(
			"SELECT SYS_CONTEXT('USERENV', 'SERVICE_NAME') FROM DUAL",
			String.class
		);
		assertNotNull(serviceName);

		mockMvc.perform(get("/actuator/health"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("UP"));

		mockMvc.perform(get("/api/todos"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items").isArray())
			.andExpect(jsonPath("$.counts.total").isNumber());
	}

	@Test
	void fullOracleCrudLifecycleAndCleanupWorkEndToEnd() throws Exception {
		String initialTitle = runPrefix + "Oracle CRUD 생성 테스트";
		String updatedTitle = runPrefix + "Oracle CRUD 수정 테스트";

		// 1. POST /api/todos -> 201 Created + Location
		MvcResult createResult = mockMvc.perform(post("/api/todos")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\":\"" + initialTitle + "\",\"completed\":false}"))
			.andExpect(status().isCreated())
			.andExpect(header().string("Location", matchesPattern("/api/todos/\\d+")))
			.andExpect(jsonPath("$.title").value(initialTitle))
			.andExpect(jsonPath("$.completed").value(false))
			.andReturn();

		Long createdId = extractId(createResult.getResponse().getContentAsString());
		createdTodoIds.add(createdId);
		assertEquals("/api/todos/" + createdId, createResult.getResponse().getHeader("Location"));

		// 2. GET /api/todos/{id} -> 200 OK
		mockMvc.perform(get("/api/todos/{id}", createdId))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(createdId))
			.andExpect(jsonPath("$.title").value(initialTitle))
			.andExpect(jsonPath("$.completed").value(false));

		// 3. GET /api/todos -> includes created item
		mockMvc.perform(get("/api/todos"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items[?(@.id == " + createdId + ")]").exists());

		// 4. PUT /api/todos/{id} -> 200 OK (keep runPrefix so cleanup can match on failure)
		mockMvc.perform(put("/api/todos/{id}", createdId)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\":\"" + updatedTitle + "\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(createdId))
			.andExpect(jsonPath("$.title").value(updatedTitle))
			.andExpect(jsonPath("$.completed").value(false));

		// 5. PATCH /api/todos/{id}/complete -> 200 OK
		mockMvc.perform(patch("/api/todos/{id}/complete", createdId)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"completed\":true}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.id").value(createdId))
			.andExpect(jsonPath("$.completed").value(true));

		// 6. GET /api/todos/{id} -> verify completed=true persisted in Oracle
		mockMvc.perform(get("/api/todos/{id}", createdId))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.title").value(updatedTitle))
			.andExpect(jsonPath("$.completed").value(true));

		// 7. DELETE /api/todos/{id} -> 204 No Content
		mockMvc.perform(delete("/api/todos/{id}", createdId))
			.andExpect(status().isNoContent());

		// 8. GET /api/todos/{id} -> 404 TODO_NOT_FOUND
		mockMvc.perform(get("/api/todos/{id}", createdId))
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.code").value("TODO_NOT_FOUND"));

		// 9. Verify zero rows remain for this test run prefix (escaped LIKE pattern)
		String escapedPattern = escapeLikePattern(runPrefix) + "%";
		Integer remaining = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM TB_TODO WHERE TODO_TITLE LIKE ? ESCAPE '\\'",
			Integer.class,
			escapedPattern
		);
		assertEquals(0, remaining);
	}

	private static String escapeLikePattern(String raw) {
		return raw
			.replace("\\", "\\\\")
			.replace("%", "\\%")
			.replace("_", "\\_");
	}

	private Long extractId(String jsonBody) {
		String idText = jsonBody.replaceAll(".*\"id\"\\s*:\\s*(\\d+).*", "$1");
		return Long.parseLong(idText);
	}
}
