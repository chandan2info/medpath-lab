package com.medpath.lis.system.service;

import com.medpath.lis.common.config.StorageProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class AdminAuditServiceTest {
    @TempDir Path temporaryDirectory;

    @Test
    void appendsAndReadsAdministrativeEventsFromExcelWorkbook() throws Exception {
        AdminAuditService service = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));

        service.record("admin", "TEST_MASTER_TEMPLATE_DOWNLOAD", "TEST_MASTER",
                "Downloaded Test Master workbook template.", "SUCCESS");
        service.record("admin", "TEST_MASTER_IMPORT", "TEST_MASTER",
                "Imported 20 tests into Test Master.", "SUCCESS");

        Path workbook = temporaryDirectory.resolve("System/Admin_Activity.xlsx");
        assertTrue(Files.isRegularFile(workbook));

        List<AdminAuditService.AdminActivityEntry> entries = service.findRecent();
        assertEquals(2, entries.size());
        assertEquals("TEST_MASTER_IMPORT", entries.get(0).action());
        assertEquals("TEST_MASTER", entries.get(0).module());
        assertEquals("SUCCESS", entries.get(0).status());
        assertEquals("TEST_MASTER_TEMPLATE_DOWNLOAD", entries.get(1).action());
    }

    @Test
    void recordsFailedAdministrativeActions() {
        AdminAuditService service = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));

        service.record("admin", "TEST_MASTER_IMPORT", "TEST_MASTER",
                "Workbook validation failed.", "FAILED");

        AdminAuditService.AdminActivityEntry entry = service.findRecent().get(0);
        assertEquals("FAILED", entry.status());
        assertEquals("Workbook validation failed.", entry.description());
    }


    @Test
    void returnsFilteredActivityPagesWithAccurateTotals() {
        AdminAuditService service = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));
        service.record("admin", "TEST_MASTER_IMPORT", "TEST_MASTER", "Imported tests", "SUCCESS");
        service.record("operator", "DATA_RESET", "DATA_MANAGEMENT", "Reset failed", "FAILED");
        service.record("admin", "TEST_MASTER_DOWNLOAD", "TEST_MASTER", "Downloaded template", "SUCCESS");

        AdminAuditService.AdminActivityPage firstPage =
                service.findPage(0, 1, "admin", "TEST_MASTER", "SUCCESS", null, null);
        assertEquals(1, firstPage.content().size());
        assertEquals(2, firstPage.totalElements());
        assertEquals(2, firstPage.totalPages());
        assertEquals("TEST_MASTER_DOWNLOAD", firstPage.content().get(0).action());

        AdminAuditService.AdminActivityPage secondPage =
                service.findPage(1, 1, "admin", "TEST_MASTER", "SUCCESS", null, null);
        assertEquals("TEST_MASTER_IMPORT", secondPage.content().get(0).action());
    }

    @Test
    void readsLegacyResetEntriesAlongsideNewAuditWorkbook() throws Exception {
        Path system = Files.createDirectories(temporaryDirectory.resolve("System"));
        Files.writeString(system.resolve("data-reset-audit.log"),
                "2026-12-04T10:00:00Z | actor=admin | deletedFiles=4" + System.lineSeparator());

        AdminAuditService service = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));

        AdminAuditService.AdminActivityEntry entry = service.findRecent().get(0);
        assertEquals("TEST_DATA_RESET", entry.action());
        assertEquals("4", entry.description().replaceAll("\\D", ""));
    }
}
