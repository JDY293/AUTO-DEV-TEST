package com.autodev.todo.exception;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.autodev.todo.common.api.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@SpringBootTest
@AutoConfigureMockMvc
@Import(GlobalExceptionHandlerTests.TestProbeController.class)
class GlobalExceptionHandlerTests {

	@Autowired
	private MockMvc mockMvc;

	@Test
	void validDtoReturnsApiResponseOk() throws Exception {
		mockMvc.perform(post("/api/test-probe/validate")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\":\"검증 통과\",\"completed\":true}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.success").value(true))
			.andExpect(jsonPath("$.data.title").value("검증 통과"))
			.andExpect(jsonPath("$.timestamp").isNotEmpty());
	}

	@Test
	void invalidDtoReturns400WithFieldErrors() throws Exception {
		mockMvc.perform(post("/api/test-probe/validate")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"title\":\"   \"}"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
			.andExpect(jsonPath("$.path").value("/api/test-probe/validate"))
			.andExpect(jsonPath("$.fieldErrors.length()").value(2));
	}

	@Test
	void malformedJsonReturns400ValidationError() throws Exception {
		mockMvc.perform(post("/api/test-probe/validate")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{broken-json"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
	}

	@Test
	void pathTypeMismatchReturns400InvalidParameter() throws Exception {
		mockMvc.perform(get("/api/test-probe/items/not-a-number"))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400))
			.andExpect(jsonPath("$.code").value("INVALID_PARAMETER"))
			.andExpect(jsonPath("$.fieldErrors[0].field").value("id"));
	}

	@Test
	void apiExceptionReturnsMappedStatusAndCode() throws Exception {
		mockMvc.perform(get("/api/test-probe/not-found"))
			.andExpect(status().isNotFound())
			.andExpect(jsonPath("$.status").value(404))
			.andExpect(jsonPath("$.code").value("TODO_NOT_FOUND"));
	}

	@Test
	void unhandledExceptionReturns500WithoutLeakingInternalMessage() throws Exception {
		mockMvc.perform(get("/api/test-probe/boom"))
			.andExpect(status().isInternalServerError())
			.andExpect(jsonPath("$.status").value(500))
			.andExpect(jsonPath("$.code").value("INTERNAL_SERVER_ERROR"))
			.andExpect(jsonPath("$.message", not(containsString("secret-db-internal"))));
	}

	record SampleValidationRequest(
		@NotBlank(message = "제목은 필수입니다.")
		@Size(max = 500, message = "제목은 500자 이하여야 합니다.")
		String title,
		@NotNull(message = "completed 값은 필수입니다.")
		Boolean completed
	) {
	}

	@RestController
	@RequestMapping("/api/test-probe")
	static class TestProbeController {

		@PostMapping("/validate")
		ApiResponse<SampleValidationRequest> validate(@Valid @RequestBody SampleValidationRequest req) {
			return ApiResponse.ok(req);
		}

		@GetMapping("/items/{id}")
		ApiResponse<Long> getItem(@PathVariable Long id) {
			return ApiResponse.ok(id);
		}

		@GetMapping("/not-found")
		void notFound() {
			throw new ApiException(ErrorCode.TODO_NOT_FOUND);
		}

		@GetMapping("/boom")
		void boom() {
			throw new IllegalStateException("secret-db-internal-detail");
		}
	}
}
