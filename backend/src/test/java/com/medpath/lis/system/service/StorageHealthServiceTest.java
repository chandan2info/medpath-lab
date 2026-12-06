package com.medpath.lis.system.service;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.storage.StorageWriteHealth;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class StorageHealthServiceTest {
    @TempDir Path temporaryDirectory;

    @Test
    void reportsLocalStorageAvailabilityAndUsableSpaceWithoutExposingRootPath() throws Exception {
        StorageHealthService service = new StorageHealthService(new StorageProperties(temporaryDirectory.toString()));

        var health = service.getHealth();

        assertEquals("LOCAL_EXCEL", health.storageMode());
        assertTrue(health.dataDirectoryAvailable());
        assertNotNull(health.checkedAt());
        assertNotNull(health.usableSpaceBytes());
        assertFalse(health.toString().contains(temporaryDirectory.toString()));
    }

    @Test
    void reportsUnavailableDataDirectoryWithoutFailingHealthRequest() throws Exception {
        Path file = temporaryDirectory.resolve("not-a-directory");
        Files.writeString(file, "file");
        StorageHealthService service = new StorageHealthService(new StorageProperties(file.toString()));

        var health = service.getHealth();

        assertFalse(health.dataDirectoryAvailable());
        assertNull(health.usableSpaceBytes());
    }

    @Test
    void reportsWriteTimestampsAndSanitizedFailureDetails() throws Exception {
        StorageWriteHealth.recordSuccess();
        StorageWriteHealth.recordFailure();
        StorageHealthService service = new StorageHealthService(new StorageProperties(temporaryDirectory.toString()));

        var health = service.getHealth();

        assertNotNull(health.lastSuccessfulWriteAt());
        assertNotNull(health.lastFailureAt());
        assertTrue(health.lastFailure().contains("Check storage permissions"));
        assertFalse(health.lastFailure().contains(temporaryDirectory.toString()));
    }
}
