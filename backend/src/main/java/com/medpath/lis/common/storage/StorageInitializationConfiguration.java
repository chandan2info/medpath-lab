package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Configures and initializes the local storage infrastructure. */
@Configuration
public class StorageInitializationConfiguration {
    @Bean
    ObjectMapper storageObjectMapper() {
        return new ObjectMapper();
    }

    @Bean
    ApplicationRunner initializeLocalStorage(StorageManifestService manifestService) {
        return arguments -> manifestService.initialize();
    }
}
