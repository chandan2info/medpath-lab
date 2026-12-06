package com.medpath.lis.common.storage;

import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Ensures local storage is ready before the backend accepts requests. */
@Configuration
public class StorageInitializationConfiguration {
    @Bean
    ApplicationRunner initializeLocalStorage(StorageManifestService manifestService) {
        return arguments -> manifestService.initialize();
    }
}
