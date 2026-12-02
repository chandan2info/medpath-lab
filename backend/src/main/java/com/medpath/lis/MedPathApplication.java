package com.medpath.lis;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class MedPathApplication {
    public static void main(String[] args) {
        SpringApplication.run(MedPathApplication.class, args);
    }
}
