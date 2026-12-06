package com.medpath.lis.common.storage;

import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Process-wide, path-free summary of the most recent shared workbook write outcomes.
 * The snapshot intentionally stores no workbook names, filesystem paths or exception messages.
 */
public final class StorageWriteHealth {
    private static final AtomicReference<Snapshot> CURRENT =
            new AtomicReference<>(new Snapshot(null, null, null));

    private StorageWriteHealth() {}

    public static void recordSuccess() {
        Instant now = Instant.now();
        CURRENT.updateAndGet(previous -> new Snapshot(now, previous.lastFailureAt(), previous.lastFailure()));
    }

    public static void recordFailure() {
        Instant now = Instant.now();
        CURRENT.updateAndGet(previous -> new Snapshot(previous.lastSuccessfulWriteAt(), now,
                "A workbook save failed. Check storage permissions, available disk space and whether the workbook is open elsewhere."));
    }

    public static Snapshot snapshot() {
        return CURRENT.get();
    }

    public record Snapshot(Instant lastSuccessfulWriteAt, Instant lastFailureAt, String lastFailure) {}
}
