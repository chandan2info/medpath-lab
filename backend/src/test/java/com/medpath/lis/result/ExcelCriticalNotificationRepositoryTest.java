package com.medpath.lis.result;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.result.domain.model.CriticalNotification;
import com.medpath.lis.result.repository.infrastructure.excel.ExcelCriticalNotificationRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class ExcelCriticalNotificationRepositoryTest {
    @TempDir Path tempDirectory;

    @Test
    void persistsPhoneConfirmationAndReturnsSameRecordForIdempotentRetry() {
        var repository = new ExcelCriticalNotificationRepository(new StorageProperties(tempDirectory.toString()));
        var notification = new CriticalNotification("notification-1", "result-1", "specimen-1",
                "Potassium=7.1 mmol/L", "Dr Sharma", "phone", "Called and read back result",
                "2026-12-03T08:00:00Z", "operator-1", "critical-call-1");

        var saved = repository.record(notification);
        var retry = repository.record(new CriticalNotification("different-id", "result-1", "specimen-1",
                "Potassium=7.1 mmol/L", "Dr Sharma", "phone", "Called and read back result",
                "2026-12-03T08:01:00Z", "operator-1", "critical-call-1"));

        assertEquals(notification, saved);
        assertEquals(saved, retry);
        assertTrue(tempDirectory.resolve("Data/Critical_Notifications.xlsx").toFile().isFile());
    }

    @Test
    void rejectsIdempotencyKeyReuseForDifferentNotification() {
        var repository = new ExcelCriticalNotificationRepository(new StorageProperties(tempDirectory.toString()));
        repository.record(new CriticalNotification("notification-1", "result-1", "specimen-1",
                "Potassium=7.1 mmol/L", "Dr Sharma", "phone", "", "2026-12-03T08:00:00Z",
                "operator-1", "critical-call-1"));

        assertThrows(com.medpath.lis.common.exception.BusinessConflictException.class,
                () -> repository.record(new CriticalNotification("notification-2", "result-1", "specimen-1",
                        "Potassium=7.1 mmol/L", "Dr Verma", "phone", "", "2026-12-03T08:01:00Z",
                        "operator-1", "critical-call-1")));
    }
}
