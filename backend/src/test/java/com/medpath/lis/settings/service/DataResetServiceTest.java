package com.medpath.lis.settings.service;

import com.medpath.lis.common.config.StorageProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class DataResetServiceTest {
    @TempDir Path temp;

    @Test
    void resetRemovesWorkflowDataAndReportsButPreservesConfigurationAndSettings() throws Exception {
        Path data = Files.createDirectories(temp.resolve("Data"));
        Path reports = Files.createDirectories(temp.resolve("reports/2026/December"));
        Path configuration = Files.createDirectories(temp.resolve("Configuration"));
        Path system = Files.createDirectories(temp.resolve("System"));
        Files.writeString(data.resolve("Patients.xlsx"), "patients");
        Files.writeString(data.resolve("Billing.xlsx"), "billing");
        Files.writeString(reports.resolve("report.pdf"), "pdf");
        Files.writeString(configuration.resolve("Test_Master.xlsx"), "catalogue");
        Files.writeString(system.resolve("settings.json"), "settings");

        DataResetService service = new DataResetService(new StorageProperties(temp.toString()), true);
        DataResetService.ResetResult result = service.reset("DELETE ALL TEST DATA", "admin");

        assertTrue(result.reset());
        assertEquals(3, result.deletedFiles());
        assertFalse(Files.exists(data.resolve("Patients.xlsx")));
        assertFalse(Files.exists(data.resolve("Billing.xlsx")));
        assertFalse(Files.exists(temp.resolve("reports")));
        assertEquals("catalogue", Files.readString(configuration.resolve("Test_Master.xlsx")));
        assertEquals("settings", Files.readString(system.resolve("settings.json")));
        assertTrue(Files.exists(system.resolve("data-reset-audit.log")));
    }

    @Test
    void resetIsDisabledUnlessExplicitlyEnabled() {
        DataResetService service = new DataResetService(new StorageProperties(temp.toString()), false);
        assertFalse(service.isEnabled());
        assertThrows(RuntimeException.class, () -> service.reset("DELETE ALL TEST DATA", "admin"));
    }

    @Test
    void resetRequiresExactConfirmation() {
        DataResetService service = new DataResetService(new StorageProperties(temp.toString()), true);
        assertThrows(RuntimeException.class, () -> service.reset("delete", "admin"));
    }
}
