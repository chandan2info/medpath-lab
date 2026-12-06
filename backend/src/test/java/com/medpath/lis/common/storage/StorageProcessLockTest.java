package com.medpath.lis.common.storage;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class StorageProcessLockTest {
    @TempDir Path temporaryDirectory;

    @Test
    void preventsTwoProcessesFromOwningTheSameDataDirectory() {
        StorageProperties properties = new StorageProperties(temporaryDirectory.resolve("data").toString());
        Path lockFile = temporaryDirectory.resolve("data" + StorageProcessLock.LOCK_FILE_NAME);
        try (StorageProcessLock ignored = new StorageProcessLock(properties)) {
            assertTrue(java.nio.file.Files.exists(lockFile));
            assertThrows(LocalStorageException.class, () -> new StorageProcessLock(properties));
        }
        assertDoesNotThrow(() -> {
            try (StorageProcessLock ignored = new StorageProcessLock(properties)) {
                assertTrue(java.nio.file.Files.exists(lockFile));
            }
        });
    }
}
