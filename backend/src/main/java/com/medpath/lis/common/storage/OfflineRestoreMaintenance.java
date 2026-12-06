package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;

import java.nio.file.Path;

/**
 * Standalone offline restore entry point.
 *
 * Exit codes are consumed by the Electron supervisor:
 * 0 = activated data passed verification;
 * 10 = restore failed but the original data directory was preserved/restored;
 * 20 = automatic rollback could not be verified; keep the backend stopped.
 */
public final class OfflineRestoreMaintenance {
    private OfflineRestoreMaintenance() {}

    public static void main(String[] arguments) {
        if (arguments.length < 1 || arguments.length > 2) {
            System.err.println("Usage: OfflineRestoreMaintenance <backup-archive.zip> [data-directory]");
            System.exit(10);
            return;
        }
        String configuredRoot = arguments.length == 2
                ? arguments[1]
                : System.getenv().getOrDefault("MEDPATH_DATA_DIR", "./MedPath_Data");
        try {
            StorageProperties storage = new StorageProperties(configuredRoot);
            OfflineRestoreService.RestoreResult result = new OfflineRestoreService(storage, new ObjectMapper())
                    .restore(Path.of(arguments[0]).toAbsolutePath().normalize());
            if (!result.verified()) {
                System.err.println("Restore did not pass verification.");
                System.exit(10);
                return;
            }
            System.out.println("Restore verified: " + result.verified());
            System.out.println("Active data directory: " + result.activeDirectory());
            System.out.println("Pre-restore backup: " + result.preRestoreBackup());
            System.out.println("Previous data retained at: " + result.rollbackDirectory());
            System.out.println(result.message());
            System.exit(0);
        } catch (Throwable failure) {
            String message = failure.getMessage() == null ? "Restore failed." : failure.getMessage();
            System.err.println(message);
            if (message.contains("automatic rollback also failed")) {
                System.exit(20);
            }
            System.exit(10);
        }
    }
}
