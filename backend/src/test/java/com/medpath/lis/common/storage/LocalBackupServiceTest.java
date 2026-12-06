package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

class LocalBackupServiceTest {
    @TempDir Path temporaryDirectory;

    @Test
    void createsBackupAndExcludesBackupDirectoryAndTransientLocks() throws Exception {
        Path root = temporaryDirectory.resolve("data");
        Files.createDirectories(root.resolve("System"));
        Files.createDirectories(root.resolve("Data"));
        Files.createDirectories(root.resolve("Backups"));
        Files.writeString(root.resolve("System/storage-manifest.json"),
                "{\"application\":\"MedPath LIS\",\"schemaVersion\":1}");
        Files.writeString(root.resolve("Data/patients.xlsx"), "sample");
        Files.writeString(root.resolve("Data/.patients.xlsx.lock"), "lock");
        LocalBackupService service = service(root);

        LocalBackupService.BackupResult backup = service.createBackup();
        assertTrue(Files.exists(root.resolve("Backups").resolve(backup.fileName())));
        assertEquals(1, service.listBackups().size());
        try (var zip = new java.util.zip.ZipFile(root.resolve("Backups").resolve(backup.fileName()).toFile())) {
            assertNotNull(zip.getEntry("System/storage-manifest.json"));
            assertNotNull(zip.getEntry("Data/patients.xlsx"));
            assertNull(zip.getEntry("Data/.patients.xlsx.lock"));
            assertTrue(zip.stream().noneMatch(entry -> entry.getName().startsWith("Backups/")));
        }
    }

    @Test
    void downloadsOnlyGeneratedBackupNamesAndRetainsOnlyTenNewestBackups() throws Exception {
        Path root = temporaryDirectory.resolve("retention");
        Files.createDirectories(root.resolve("System"));
        Files.writeString(root.resolve("System/storage-manifest.json"),
                "{\"application\":\"MedPath LIS\",\"schemaVersion\":1}");
        LocalBackupService service = service(root);
        for (int index = 0; index < 11; index++) {
            service.createBackup();
            Thread.sleep(2);
        }
        assertEquals(10, service.listBackups().size());
        String name = service.listBackups().get(0).fileName();
        assertTrue(Files.isRegularFile(service.requireBackupFile(name)));
        assertThrows(IllegalArgumentException.class, () -> service.requireBackupFile("../outside.zip"));
        assertThrows(IllegalArgumentException.class, () -> service.requireBackupFile("anything.zip"));
    }

    @Test
    void validatesCompatibleRestoreArchiveWithoutActivatingIt() throws Exception {
        byte[] archive = archive("System/storage-manifest.json",
                "{\"application\":\"MedPath LIS\",\"schemaVersion\":1}".getBytes());
        var preview = service(temporaryDirectory.resolve("data"))
                .validateRestoreArchive(new ByteArrayInputStream(archive));
        assertEquals(1, preview.schemaVersion());
        assertFalse(preview.activated());
        assertTrue(preview.entryCount() >= 1);
    }

    @Test
    void preparesValidatedRestoreArchiveWithoutChangingActiveData() throws Exception {
        Path root = temporaryDirectory.resolve("prepared-restore");
        Files.createDirectories(root.resolve("System"));
        Files.writeString(root.resolve("System/storage-manifest.json"),
                "{\\"application\\":\\"MedPath LIS\\",\\"schemaVersion\\":1}");
        Path activeWorkbook = root.resolve("Data/patients.xlsx");
        Files.createDirectories(activeWorkbook.getParent());
        Files.writeString(activeWorkbook, "active-data");
        byte[] archive = archive("System/storage-manifest.json",
                "{\\"application\\":\\"MedPath LIS\\",\\"schemaVersion\\":1}".getBytes());

        var plan = service(root).prepareRestore(new ByteArrayInputStream(archive));

        assertEquals("STAGED_NOT_ACTIVATED", plan.status());
        assertFalse(plan.stagedFileName().isBlank());
        assertTrue(Files.isRegularFile(root.resolve("Backups/Restore-Staging").resolve(plan.stagedFileName())));
        assertEquals("active-data", Files.readString(activeWorkbook));
    }

    @Test
    void doesNotStageAnInvalidRestoreArchive() throws Exception {
        Path root = temporaryDirectory.resolve("invalid-restore");
        byte[] archive = archive("../outside.txt", "unsafe".getBytes());
        assertThrows(IllegalArgumentException.class, () ->
                service(root).prepareRestore(new ByteArrayInputStream(archive)));
        assertFalse(Files.exists(root.resolve("Backups/Restore-Staging"))
                && Files.list(root.resolve("Backups/Restore-Staging")).findAny().isPresent());
    }

    @Test
    void rejectsZipSlipPaths() throws Exception {
        byte[] archive = archive("../outside.txt", "unsafe".getBytes());
        assertThrows(IllegalArgumentException.class, () -> service(temporaryDirectory.resolve("data"))
                .validateRestoreArchive(new ByteArrayInputStream(archive)));
    }

    @Test
    void rejectsArchiveWithoutMedPathManifest() throws Exception {
        byte[] archive = archive("Data/patients.xlsx", "workbook".getBytes());
        assertThrows(IllegalArgumentException.class, () -> service(temporaryDirectory.resolve("data"))
                .validateRestoreArchive(new ByteArrayInputStream(archive)));
    }

    private LocalBackupService service(Path root) {
        return new LocalBackupService(new StorageProperties(root.toString()), new ObjectMapper());
    }

    private byte[] archive(String name, byte[] content) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry(name));
            zip.write(content);
            zip.closeEntry();
        }
        return bytes.toByteArray();
    }
}
