package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;
import com.medpath.lis.common.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Creates local, self-contained backups and performs a non-destructive restore
 * archive preflight. Applying a restore is deliberately not exposed while the
 * application is running; a future desktop maintenance workflow must stop the
 * backend before replacing authoritative data.
 */
@Service
public class LocalBackupService {
    private static final String BACKUP_DIRECTORY = "Backups";
    private static final String MANIFEST_ENTRY = "System/storage-manifest.json";
    private static final int MAX_RESTORE_ENTRIES = 10_000;
    private static final int MAX_RETAINED_BACKUPS = 10;
    private static final long MAX_RESTORE_EXPANDED_BYTES = 2L * 1024 * 1024 * 1024;
    private static final long MAX_RESTORE_ARCHIVE_BYTES = 512L * 1024 * 1024;
    private static final String RESTORE_STAGING_DIRECTORY = "Backups/Restore-Staging";
    private static final DateTimeFormatter BACKUP_TIMESTAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneOffset.UTC);

    private final StorageProperties storage;
    private final ObjectMapper objectMapper;

    public LocalBackupService(StorageProperties storage, ObjectMapper objectMapper) {
        this.storage = storage;
        this.objectMapper = objectMapper;
    }

    public BackupResult createBackup() {
        Path root = storage.getRoot().toAbsolutePath().normalize();
        Path backupDirectory = storage.resolve(BACKUP_DIRECTORY);
        Path temporary = null;
        try {
            Files.createDirectories(backupDirectory);
            String fileName = "medpath-backup-" + BACKUP_TIMESTAMP.format(Instant.now())
                    + "-" + UUID.randomUUID().toString().substring(0, 8) + ".zip";
            Path target = backupDirectory.resolve(fileName);
            temporary = Files.createTempFile(backupDirectory, ".medpath-backup-", ".tmp");
            try (OutputStream fileOutput = Files.newOutputStream(temporary);
                 ZipOutputStream zip = new ZipOutputStream(fileOutput)) {
                Files.walkFileTree(root, new SimpleFileVisitor<>() {
                    @Override
                    public FileVisitResult preVisitDirectory(Path directory, BasicFileAttributes attributes) {
                        if (!directory.equals(root) && directory.equals(backupDirectory)) {
                            return FileVisitResult.SKIP_SUBTREE;
                        }
                        return FileVisitResult.CONTINUE;
                    }

                    @Override
                    public FileVisitResult visitFile(Path file, BasicFileAttributes attributes) throws IOException {
                        if (!attributes.isRegularFile() || attributes.isSymbolicLink() || isTransient(file)) {
                            return FileVisitResult.CONTINUE;
                        }
                        String entryName = root.relativize(file).toString().replace('\\', '/');
                        zip.putNextEntry(new ZipEntry(entryName));
                        Files.copy(file, zip);
                        zip.closeEntry();
                        return FileVisitResult.CONTINUE;
                    }
                });
            }
            try {
                Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException exception) {
                Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
            }
            temporary = null;
            pruneOldBackups();
            return new BackupResult(fileName, Files.size(target), Instant.now());
        } catch (Exception exception) {
            throw new LocalStorageException("Unable to create a local MedPath backup.", exception);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            }
        }
    }

    /**
     * Resolves a backup by its generated filename only. Caller-supplied paths
     * and arbitrary ZIP names are never accepted.
     */
    public Path requireBackupFile(String fileName) {
        if (fileName == null || !fileName.matches("medpath-backup-[0-9]{8}-[0-9]{6}-[a-f0-9]{8}\\.zip")) {
            throw new IllegalArgumentException("Invalid backup filename.");
        }
        Path backup = storage.resolve(BACKUP_DIRECTORY, fileName);
        if (!Files.isRegularFile(backup)) {
            throw new ResourceNotFoundException("The requested local backup was not found.");
        }
        return backup;
    }

    private void pruneOldBackups() throws IOException {
        Path directory = storage.resolve(BACKUP_DIRECTORY);
        try (var files = Files.list(directory)) {
            List<Path> backups = files.filter(Files::isRegularFile)
                    .filter(path -> path.getFileName().toString()
                            .matches("medpath-backup-[0-9]{8}-[0-9]{6}-[a-f0-9]{8}\\.zip"))
                    .sorted((left, right) -> {
                        try {
                            return Files.getLastModifiedTime(right).compareTo(Files.getLastModifiedTime(left));
                        } catch (IOException exception) {
                            throw new LocalStorageException("Unable to order local backups for retention.", exception);
                        }
                    })
                    .toList();
            for (int index = MAX_RETAINED_BACKUPS; index < backups.size(); index++) {
                Files.deleteIfExists(backups.get(index));
            }
        }
    }

    public List<BackupInfo> listBackups() {
        Path directory = storage.resolve(BACKUP_DIRECTORY);
        if (Files.notExists(directory)) return List.of();
        try (var files = Files.list(directory)) {
            return files.filter(Files::isRegularFile)
                    .filter(path -> path.getFileName().toString().matches("medpath-backup-[0-9]{8}-[0-9]{6}-[a-f0-9]{8}\\.zip"))
                    .map(path -> {
                        try {
                            return new BackupInfo(path.getFileName().toString(), Files.size(path),
                                    Files.getLastModifiedTime(path).toInstant());
                        } catch (IOException exception) {
                            throw new LocalStorageException("Unable to inspect a local backup file.", exception);
                        }
                    })
                    .sorted((left, right) -> right.createdAt().compareTo(left.createdAt()))
                    .toList();
        } catch (IOException exception) {
            throw new LocalStorageException("Unable to list local MedPath backups.", exception);
        }
    }

    /**
     * Validates archive paths, expanded size and the MedPath storage manifest.
     * This is a preflight only: it never extracts or replaces active data.
     */
    public RestorePreview validateRestoreArchive(InputStream archive) {
        if (archive == null) throw new IllegalArgumentException("A backup archive is required.");
        int entries = 0;
        long expandedBytes = 0;
        JsonNode manifest = null;
        byte[] buffer = new byte[8192];
        try (ZipInputStream zip = new ZipInputStream(archive)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                entries++;
                if (entries > MAX_RESTORE_ENTRIES) {
                    throw new IllegalArgumentException("Backup contains too many files.");
                }
                String name = entry.getName();
                validateEntryName(name);
                if (!entry.isDirectory()) {
                    int read;
                    java.io.ByteArrayOutputStream manifestBytes = MANIFEST_ENTRY.equals(name)
                            ? new java.io.ByteArrayOutputStream() : null;
                    while ((read = zip.read(buffer)) != -1) {
                        expandedBytes += read;
                        if (expandedBytes > MAX_RESTORE_EXPANDED_BYTES) {
                            throw new IllegalArgumentException("Backup expands beyond the supported size limit.");
                        }
                        if (manifestBytes != null) {
                            if (manifestBytes.size() + read > 64 * 1024) {
                                throw new IllegalArgumentException("Storage manifest in backup is too large.");
                            }
                            manifestBytes.write(buffer, 0, read);
                        }
                    }
                    if (manifestBytes != null) manifest = objectMapper.readTree(manifestBytes.toByteArray());
                }
                zip.closeEntry();
            }
            if (manifest == null) throw new IllegalArgumentException("Backup does not contain the MedPath storage manifest.");
            int schemaVersion = manifest.path("schemaVersion").asInt(-1);
            if (!"MedPath LIS".equals(manifest.path("application").asText())
                    || schemaVersion != StorageManifestService.CURRENT_SCHEMA_VERSION) {
                throw new IllegalArgumentException("Backup belongs to an unsupported MedPath storage schema.");
            }
            return new RestorePreview(entries, expandedBytes, schemaVersion, false,
                    "Archive is valid. Restore activation is not performed while the application is running.");
        } catch (IllegalArgumentException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new LocalStorageException("Unable to validate the selected MedPath backup.", exception);
        }
    }

    /**
     * Stores a validated restore archive in an isolated staging directory.
     * The active data root is never extracted into or modified by this method.
     * A desktop maintenance process must later consume the staged archive while
     * the backend is stopped.
     */
    public RestorePlan prepareRestore(InputStream archive) {
        if (archive == null) throw new IllegalArgumentException("A backup archive is required.");
        Path stagingDirectory = storage.resolve("Backups", "Restore-Staging");
        Path temporary = null;
        try {
            Files.createDirectories(stagingDirectory);
            temporary = Files.createTempFile(stagingDirectory, ".restore-upload-", ".tmp");
            long copied = 0;
            byte[] buffer = new byte[8192];
            try (OutputStream output = Files.newOutputStream(temporary)) {
                int read;
                while ((read = archive.read(buffer)) != -1) {
                    copied += read;
                    if (copied > MAX_RESTORE_ARCHIVE_BYTES) {
                        throw new IllegalArgumentException("Backup archive exceeds the supported upload size.");
                    }
                    output.write(buffer, 0, read);
                }
            }
            RestorePreview preview;
            try (InputStream stagedInput = Files.newInputStream(temporary)) {
                preview = validateRestoreArchive(stagedInput);
            }
            String planId = UUID.randomUUID().toString();
            Path stagedArchive = stagingDirectory.resolve("restore-" + planId + ".zip");
            try {
                Files.move(temporary, stagedArchive, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException exception) {
                Files.move(temporary, stagedArchive);
            }
            temporary = null;
            return new RestorePlan(planId, stagedArchive.getFileName().toString(),
                    Files.size(stagedArchive), preview.entryCount(), preview.expandedBytes(),
                    preview.schemaVersion(), "STAGED_NOT_ACTIVATED",
                    "Restore archive validated and staged. Active data has not been changed.");
        } catch (IllegalArgumentException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new LocalStorageException("Unable to prepare the selected MedPath restore archive.", exception);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            }
        }
    }

    public record RestorePlan(String planId, String stagedFileName, long archiveSizeBytes,
                              int entryCount, long expandedBytes, int schemaVersion,
                              String status, String message) {}

    private static void validateEntryName(String name) {
        if (name == null || name.isBlank() || name.startsWith("/") || name.startsWith("\\")
                || name.matches("^[A-Za-z]:.*") || name.contains("\\\\")) {
            throw new IllegalArgumentException("Backup contains an unsafe file path.");
        }
        for (String segment : name.split("/")) {
            if (segment.isBlank() || ".".equals(segment) || "..".equals(segment)) {
                throw new IllegalArgumentException("Backup contains an unsafe file path.");
            }
        }
    }

    private static boolean isTransient(Path file) {
        String name = file.getFileName().toString();
        return name.endsWith(".lock") || name.endsWith(".tmp")
                || name.startsWith(".medpath-workbook-") || name.startsWith(".medpath-pdf-")
                || name.startsWith(".medpath-backup-");
    }

    public record BackupResult(String fileName, long sizeBytes, Instant createdAt) {}
    public record BackupInfo(String fileName, long sizeBytes, Instant createdAt) {}
    public record RestorePreview(int entryCount, long expandedBytes, int schemaVersion,
                                 boolean activated, String message) {}
}
