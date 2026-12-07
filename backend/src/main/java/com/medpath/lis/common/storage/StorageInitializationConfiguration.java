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

    @Bean(destroyMethod = "close")
    StorageProcessLock storageProcessLock(com.medpath.lis.common.config.StorageProperties storageProperties) {
        return new StorageProcessLock(storageProperties);
    }

    @Bean
    ApplicationRunner initializeLocalStorage(StorageManifestService manifestService,
                                              StorageProcessLock processLock) {
        return arguments -> manifestService.initialize();
    }
}
