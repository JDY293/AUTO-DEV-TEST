package com.autodev.todo;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class AutoDevTodoApplication {

	public static void main(String[] args) {
		SpringApplication.run(AutoDevTodoApplication.class, args);
	}
}
