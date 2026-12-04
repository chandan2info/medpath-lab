package com.medpath.lis.settings.service;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.system.service.AdminAuditService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Destructive reset of local development/test workflow data. */
@Service
public class DataResetService {
    private static final Logger log = LoggerFactory.getLogger(DataResetService.class);
    private static final String CONFIRMATION = "DELETE ALL TEST DATA";
    private static final List<String> WORKBOOKS = List.of(
            "Patients.xlsx", "Visits.xlsx", "Test_Orders.xlsx", "Billing.xlsx",
            "Samples.xlsx", "Results.xlsx", "reports.xlsx", "Critical_Notifications.xlsx"
    );
    private final Path root;
    private final boolean enabled;
    private final AdminAuditService auditService;

    public DataResetService(StorageProperties storage,
            @Value("${medpath.data-reset.enabled:false}") boolean enabled,
            AdminAuditService auditService) {
        this.root = storage.getRoot().toAbsolutePath().normalize();
        this.enabled = enabled;
        this.auditService = auditService;
    }

    public boolean isEnabled() { return enabled; }

    public synchronized ResetResult reset(String confirmation, String actor) {
        if (!enabled) {
            auditService.record(actor, "TEST_DATA_RESET", "DATA_MANAGEMENT",
                    "Test data reset was rejected because reset is disabled for this environment.", "FAILED");
            throw new BusinessValidationException("Test data reset is disabled. Enable it explicitly for a development/test installation.");
        }
        if (!CONFIRMATION.equals(confirmation)) {
            auditService.record(actor, "TEST_DATA_RESET", "DATA_MANAGEMENT",
                    "Test data reset was rejected because the confirmation phrase did not match.", "FAILED");
            throw new BusinessValidationException("Confirmation phrase does not match.");
        }
        if (Files.isSymbolicLink(root)) throw new BusinessValidationException("The configured data root cannot be a symbolic link.");

        Path data = root.resolve(StorageConstants.DATA_DIRECTORY).normalize();
        Path reports = root.resolve("reports").normalize();
        if (!data.startsWith(root) || !reports.startsWith(root)) {
            throw new BusinessValidationException("Configured storage paths are invalid.");
        }

        Path staging = root.resolve(".reset-staging-" + UUID.randomUUID()).normalize();
        List<Path[]> moved = new ArrayList<>();
        int deletedFiles = 0;
        String timestamp;
        String safeActor = actor == null || actor.isBlank() ? "administrator" : actor.replaceAll("[\\r\\n\\t]", " ");
        try {
            Files.createDirectories(staging);
            for (String workbook : WORKBOOKS) {
                Path source = data.resolve(workbook).normalize();
                if (!source.startsWith(data) || Files.isSymbolicLink(source)) {
                    throw new IOException("Unsafe data file path: " + workbook);
                }
                if (Files.exists(source, LinkOption.NOFOLLOW_LINKS)) {
                    Path target = staging.resolve("data-" + workbook);
                    moveSafely(source, target);
                    moved.add(new Path[]{source, target});
                }
            }
            if (Files.exists(reports, LinkOption.NOFOLLOW_LINKS)) {
                if (Files.isSymbolicLink(reports)) throw new IOException("Report archive cannot be a symbolic link.");
                Path target = staging.resolve("reports");
                moveSafely(reports, target);
                moved.add(new Path[]{reports, target});
            }
            for (Path[] entry : moved) {
                deletedFiles += countFiles(entry[1]);
                deleteTree(entry[1]);
            }
            Files.deleteIfExists(staging);
            timestamp = Instant.now().toString();
            log.warn("TEST DATA RESET completed: actor={}, timestamp={}, deletedFiles={}", safeActor, timestamp, deletedFiles);
        } catch (Exception failure) {
            for (int i = moved.size() - 1; i >= 0; i--) {
                Path[] entry = moved.get(i);
                try {
                    if (Files.exists(entry[1], LinkOption.NOFOLLOW_LINKS) && !Files.exists(entry[0], LinkOption.NOFOLLOW_LINKS)) {
                        Files.move(entry[1], entry[0], StandardCopyOption.REPLACE_EXISTING);
                    }
                } catch (Exception rollbackFailure) {
                    failure.addSuppressed(rollbackFailure);
                }
            }
            try { deleteTree(staging); } catch (Exception cleanupFailure) { failure.addSuppressed(cleanupFailure); }
            try {
                auditService.record(safeActor, "TEST_DATA_RESET", "DATA_MANAGEMENT",
                        "Test data reset failed: " + (failure.getMessage() == null ? "Unexpected error" : failure.getMessage()),
                        "FAILED");
            } catch (RuntimeException auditFailure) {
                failure.addSuppressed(auditFailure);
            }
            throw new IllegalStateException("Test data reset failed. The service attempted to restore moved files; inspect the backend log before retrying.", failure);
        }
        try {
            auditService.record(safeActor, "TEST_DATA_RESET", "DATA_MANAGEMENT",
                    "Test data reset completed; " + deletedFiles + " files removed.", "SUCCESS");
        } catch (RuntimeException auditFailure) {
            throw new IllegalStateException("Test data reset completed, but the administrator audit event could not be persisted.",
                    auditFailure);
        }
        return new ResetResult(true, deletedFiles, timestamp);
    }

    private void moveSafely(Path source, Path target) throws IOException {
        try { Files.move(source, target, StandardCopyOption.ATOMIC_MOVE); }
        catch (AtomicMoveNotSupportedException ex) { Files.move(source, target); }
    }

    private int countFiles(Path path) throws IOException {
        if (Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) return 1;
        try (var stream = Files.walk(path)) {
            return (int) stream.filter(p -> Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)).count();
        }
    }

    private void deleteTree(Path path) throws IOException {
        if (!Files.exists(path, LinkOption.NOFOLLOW_LINKS)) return;
        try (var stream = Files.walk(path)) {
            for (Path item : stream.sorted((a, b) -> b.getNameCount() - a.getNameCount()).toList()) {
                Files.deleteIfExists(item);
            }
        }
    }

    public record ResetResult(boolean reset, int deletedFiles, String completedAt) {}
}
