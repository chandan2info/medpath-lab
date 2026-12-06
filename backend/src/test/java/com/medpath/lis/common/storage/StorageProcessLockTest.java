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
        StorageProperties properties = new StorageProperties(temporaryDirectory.toString());
        try (StorageProcessLock ignored = new StorageProcessLock(properties)) {
            assertThrows(LocalStorageException.class, () -> new StorageProcessLock(properties));
        }
        assertDoesNotThrow(() -> {
            try (StorageProcessLock ignored = new StorageProcessLock(properties)) {
                assertTrue(java.nio.file.Files.exists(temporaryDirectory.resolve(StorageProcessLock.LOCK_FILE_NAME)));
            }
        });
    }
}
