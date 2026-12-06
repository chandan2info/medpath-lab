package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class OfflineRestoreServiceTest {
    @TempDir Path temporaryDirectory;

    @Test
    void activatesVerifiedArchiveAndRetainsPreRestoreBackupAndRollbackDirectory() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");
        Files.createDirectories(root.resolve("System"));
        Files.createDirectories(root.resolve("Data"));
        Files.writeString(root.resolve("System/storage-manifest.json"), manifest());
        Files.writeString(root.resolve("Data/old.txt"), "old-record");
        Path archive = temporaryDirectory.resolve("restore.zip");
        Files.write(archive, archive(manifest(), "new-record"));

        var result = new OfflineRestoreService(new StorageProperties(root.toString()), new ObjectMapper())
                .restore(archive);

        assertTrue(result.verified());
        assertEquals("new-record", Files.readString(root.resolve("Data/new.txt")));
        assertFalse(Files.exists(root.resolve("Data/old.txt")));
        assertTrue(Files.isRegularFile(result.preRestoreBackup()));
        assertTrue(Files.isRegularFile(result.rollbackDirectory().resolve("Data/old.txt")));
    }

    @Test
    void preservesOriginalDirectoryWhenStagedVerificationFails() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");
        Files.createDirectories(root.resolve("System"));
        Files.createDirectories(root.resolve("Data"));
        Files.writeString(root.resolve("System/storage-manifest.json"), manifest());
        Files.writeString(root.resolve("Data/keep.txt"), "keep-me");
        Path archive = temporaryDirectory.resolve("restore-invalid-workbook.zip");
        Files.write(archive, archive(manifest(), "replacement"));

        OfflineRestoreService service = new OfflineRestoreService(
                new StorageProperties(root.toString()), new ObjectMapper(),
                path -> { throw new LocalStorageException("Injected verification failure.", null); });

        assertThrows(LocalStorageException.class, () -> service.restore(archive));
        assertEquals("keep-me", Files.readString(root.resolve("Data/keep.txt")));
    }

    @Test
    void restoresPreviousDirectoryWhenPostActivationVerificationFails() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data-Rollback");
        Files.createDirectories(root.resolve("System"));
        Files.createDirectories(root.resolve("Data"));
        Files.writeString(root.resolve("System/storage-manifest.json"), manifest());
        Files.writeString(root.resolve("Data/keep.txt"), "original");
        Path archive = temporaryDirectory.resolve("restore-rollback.zip");
        Files.write(archive, archive(manifest(), "replacement"));
        AtomicInteger verificationCalls = new AtomicInteger();
        OfflineRestoreService service = new OfflineRestoreService(
                new StorageProperties(root.toString()), new ObjectMapper(), path -> {
                    if (verificationCalls.incrementAndGet() == 2) {
                        throw new LocalStorageException("Injected post-activation verification failure.", null);
                    }
                });

        assertThrows(LocalStorageException.class, () -> service.restore(archive));
        assertEquals("original", Files.readString(root.resolve("Data/keep.txt")));
    }

    @Test
    void rejectsWindowsBackslashTraversalWithoutChangingActiveDirectory() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data-Windows");
        Files.createDirectories(root.resolve("System"));
        Files.createDirectories(root.resolve("Data"));
        Files.writeString(root.resolve("System/storage-manifest.json"), manifest());
        Files.writeString(root.resolve("Data/keep.txt"), "keep-me");
        Path archive = temporaryDirectory.resolve("windows-unsafe.zip");
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("Data\\..\\escape.txt"));
            zip.write("unsafe".getBytes());
            zip.closeEntry();
        }
        Files.write(archive, bytes.toByteArray());

        assertThrows(IllegalArgumentException.class, () ->
                new OfflineRestoreService(new StorageProperties(root.toString()), new ObjectMapper()).restore(archive));
        assertEquals("keep-me", Files.readString(root.resolve("Data/keep.txt")));
    }

    @Test
    void rejectsTraversalWithoutChangingActiveDirectory() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");
        Files.createDirectories(root.resolve("System"));
        Files.createDirectories(root.resolve("Data"));
        Files.writeString(root.resolve("System/storage-manifest.json"), manifest());
        Files.writeString(root.resolve("Data/keep.txt"), "keep-me");
        Path archive = temporaryDirectory.resolve("unsafe.zip");
        Files.write(archive, unsafeArchive());

        assertThrows(IllegalArgumentException.class, () ->
                new OfflineRestoreService(new StorageProperties(root.toString()), new ObjectMapper()).restore(archive));
        assertEquals("keep-me", Files.readString(root.resolve("Data/keep.txt")));
    }

    private static String manifest() {
        return "{\"application\":\"MedPath LIS\",\"schemaVersion\":1}";
    }

    private static byte[] archive(String manifest, String value) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("System/storage-manifest.json"));
            zip.write(manifest.getBytes());
            zip.closeEntry();
            zip.putNextEntry(new ZipEntry("Data/new.txt"));
            zip.write(value.getBytes());
            zip.closeEntry();
        }
        return bytes.toByteArray();
    }

    private static byte[] unsafeArchive() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("../escape.txt"));
            zip.write("unsafe".getBytes());
            zip.closeEntry();
        }
        return bytes.toByteArray();
    }
}
