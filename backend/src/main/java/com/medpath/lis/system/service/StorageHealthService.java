package com.medpath.lis.system.service;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.storage.StorageWriteHealth;
import com.medpath.lis.system.model.dto.StorageHealthDto;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.FileStore;
import java.nio.file.Path;
import java.time.Instant;

/** Builds a safe operational view of the local storage subsystem. */
@Service
public class StorageHealthService {
    private static final String STORAGE_MODE = "LOCAL_EXCEL";
    private final StorageProperties storage;

    public StorageHealthService(StorageProperties storage) {
        this.storage = storage;
    }

    public StorageHealthDto getHealth() {
        Path root = storage.getRoot().toAbsolutePath().normalize();
        boolean available = Files.isDirectory(root) && Files.isWritable(root);
        Long usableSpace = null;
        if (available) {
            try {
                FileStore fileStore = Files.getFileStore(root);
                usableSpace = fileStore.getUsableSpace();
            } catch (IOException | SecurityException ignored) {
                // Disk-space telemetry is optional and may be unavailable on some platforms.
            }
        }

        StorageWriteHealth.Snapshot writes = StorageWriteHealth.snapshot();
        return new StorageHealthDto(STORAGE_MODE, available, Instant.now(),
                writes.lastSuccessfulWriteAt(), writes.lastFailureAt(), writes.lastFailure(), usableSpace);
    }
}
