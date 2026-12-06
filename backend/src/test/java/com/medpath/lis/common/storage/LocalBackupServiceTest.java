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
