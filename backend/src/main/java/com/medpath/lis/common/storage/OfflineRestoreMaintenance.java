package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;

import java.nio.file.Path;

/**
 * Standalone offline restore entry point. Invoke through Maven exec:java while
 * the MedPath backend is stopped. The maintenance process must acquire the
 * same data-directory OS lock before it can proceed.
 */
public final class OfflineRestoreMaintenance {
    private OfflineRestoreMaintenance() {}

    public static void main(String[] arguments) {
        if (arguments.length < 1 || arguments.length > 2) {
            throw new IllegalArgumentException(
                    "Usage: OfflineRestoreMaintenance <backup-archive.zip> [data-directory]");
        }
        String configuredRoot = arguments.length == 2
                ? arguments[1]
                : System.getenv().getOrDefault("MEDPATH_DATA_DIR", "./MedPath_Data");
        StorageProperties storage = new StorageProperties(configuredRoot);
        OfflineRestoreService.RestoreResult result = new OfflineRestoreService(storage, new ObjectMapper())
                .restore(Path.of(arguments[0]).toAbsolutePath().normalize());
        System.out.println("Restore verified: " + result.verified());
        System.out.println("Active data directory: " + result.activeDirectory());
        System.out.println("Pre-restore backup: " + result.preRestoreBackup());
        System.out.println("Previous data retained at: " + result.rollbackDirectory());
        System.out.println(result.message());
    }
}
