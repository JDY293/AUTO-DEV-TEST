package com.autodev.todo.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.cors")
public class CorsProperties {

	private List<String> allowedOrigins = List.of(
		"http://127.0.0.1:4173",
		"http://localhost:4173"
	);

	public List<String> getAllowedOrigins() {
		return allowedOrigins;
	}

	public void setAllowedOrigins(List<String> allowedOrigins) {
		if (allowedOrigins == null) {
			this.allowedOrigins = List.of();
			return;
		}
		this.allowedOrigins = allowedOrigins.stream()
			.filter(origin -> origin != null && !origin.isBlank() && !"*".equals(origin.trim()))
			.map(String::trim)
			.toList();
	}
}
