package com.autodev.todo.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class CorsConfigTests {

	@Autowired
	private MockMvc mockMvc;

	@Test
	void allowedOriginReceivesCorsHeadersOnPreflight() throws Exception {
		mockMvc.perform(options("/api/health")
				.header("Origin", "http://127.0.0.1:4173")
				.header("Access-Control-Request-Method", "GET"))
			.andExpect(status().isOk())
			.andExpect(header().string("Access-Control-Allow-Origin", "http://127.0.0.1:4173"));
	}

	@Test
	void disallowedOriginIsRejectedOnPreflight() throws Exception {
		mockMvc.perform(options("/api/health")
				.header("Origin", "https://unauthorized.example.com")
				.header("Access-Control-Request-Method", "GET"))
			.andExpect(status().isForbidden())
			.andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
	}
}
