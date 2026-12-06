package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;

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
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import java.util.zip.ZipFile;

/**
 * Offline-only restore engine. Run as a standalone maintenance command after
 * the Spring Boot backend has stopped. It acquires the same OS lock as the
 * backend, extracts and verifies into a sibling directory, creates a complete
 * pre-restore ZIP, swaps directories, and restores the previous directory if
 * post-activation verification fails.
 */
public final class OfflineRestoreService {
    private static final String MANIFEST_ENTRY = "System/storage-manifest.json";
    private static final int MAX_ENTRIES = 10_000;
    private static final long MAX_ARCHIVE_BYTES = 512L * 1024 * 1024;
    private static final long MAX_EXPANDED_BYTES = 2L * 1024 * 1024 * 1024;
    private static final DateTimeFormatter BACKUP_TIMESTAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneOffset.UTC);

    private final StorageProperties storage;
    private final ObjectMapper objectMapper;
    private final Consumer<Path> verifier;

    public OfflineRestoreService(StorageProperties storage, ObjectMapper objectMapper) {
        this(storage, objectMapper, path -> verifyRestoredDirectory(path, objectMapper));
    }

    OfflineRestoreService(StorageProperties storage, ObjectMapper objectMapper, Consumer<Path> verifier) {
        this.storage = storage;
        this.objectMapper = objectMapper;
        this.verifier = verifier;
    }

    /**
     * Activates a staged or exported MedPath backup. The archive must be a
     * regular file accessible to the local maintenance process.
     */
    public RestoreResult restore(Path archive) {
        Path root = storage.getRoot().toAbsolutePath().normalize();
        Path parent = root.getParent();
        if (parent == null || root.getFileName() == null) {
            throw new IllegalArgumentException("The MedPath data directory must have a parent directory.");
        }
        if (archive == null || !Files.isRegularFile(archive)) {
            throw new IllegalArgumentException("A readable restore archive is required.");
        }
        try (StorageProcessLock ignored = new StorageProcessLock(storage)) {
            if (Files.size(archive) > MAX_ARCHIVE_BYTES) {
                throw new IllegalArgumentException("Backup archive exceeds the supported compressed size limit.");
            }
            Path extracted = parent.resolve("." + root.getFileName() + ".restore-" + UUID.randomUUID());
            Path rollback = parent.resolve("." + root.getFileName() + ".rollback-" + UUID.randomUUID());
            Path preRestoreBackup = parent.resolve(root.getFileName() + ".pre-restore-"
                    + BACKUP_TIMESTAMP.format(Instant.now()) + "-" + UUID.randomUUID().toString().substring(0, 8) + ".zip");
            boolean originalMoved = false;
            boolean restoredActivated = false;
            try {
                Files.createDirectory(extracted);
                extractAndValidate(archive, extracted);
                verifier.accept(extracted);
                createPreRestoreBackup(root, preRestoreBackup);
                moveDirectory(root, rollback);
                originalMoved = true;
                moveDirectory(extracted, root);
                restoredActivated = true;
                verifier.accept(root);
                return new RestoreResult(root, preRestoreBackup, rollback, true,
                        "Restore activated and verified. Previous data retained for manual recovery.");
            } catch (Exception failure) {
                try {
                    if (restoredActivated && Files.exists(root)) {
                        deleteTree(root);
                    }
                    if (originalMoved && Files.exists(rollback)) {
                        moveDirectory(rollback, root);
                    }
                } catch (Exception rollbackFailure) {
                    failure.addSuppressed(rollbackFailure);
                    throw new LocalStorageException("Restore failed and automatic rollback also failed. Preserve the rollback directory at " + rollback + " and do not restart the application.", failure);
                }
                if (failure instanceof IllegalArgumentException illegalArgumentException) {
                    throw illegalArgumentException;
                }
                throw new LocalStorageException("Restore failed. The original MedPath data directory was restored when possible.", failure);
            } finally {
                if (Files.exists(extracted)) deleteTree(extracted);
            }
        } catch (IOException exception) {
            throw new LocalStorageException("Unable to perform offline MedPath restore.", exception);
        }
    }

    private static void extractAndValidate(Path archive, Path target) throws IOException {
        Set<String> names = new HashSet<>();
        long expandedBytes = 0;
        int entries = 0;
        byte[] buffer = new byte[8192];
        try (InputStream input = Files.newInputStream(archive);
             ZipInputStream zip = new ZipInputStream(input)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (++entries > MAX_ENTRIES) {
                    throw new IllegalArgumentException("Backup contains too many entries.");
                }
                String name = entry.getName();
                validateEntryName(name);
                if (!names.add(name)) {
                    throw new IllegalArgumentException("Backup contains duplicate entry paths.");
                }
                Path destination = target.resolve(name).normalize();
                if (!destination.startsWith(target)) {
                    throw new IllegalArgumentException("Backup contains a path outside the restore directory.");
                }
                if (entry.isDirectory()) {
                    Files.createDirectories(destination);
                } else {
                    Path directory = destination.getParent();
                    if (directory != null) Files.createDirectories(directory);
                    try (OutputStream output = Files.newOutputStream(destination)) {
                        int read;
                        while ((read = zip.read(buffer)) != -1) {
                            expandedBytes += read;
                            if (expandedBytes > MAX_EXPANDED_BYTES) {
                                throw new IllegalArgumentException("Backup expands beyond the supported size limit.");
                            }
                            output.write(buffer, 0, read);
                        }
                    }
                }
                zip.closeEntry();
            }
        }
        if (!Files.isRegularFile(target.resolve(MANIFEST_ENTRY))) {
            throw new IllegalArgumentException("Backup does not contain the MedPath storage manifest.");
        }
    }

    private static void validateEntryName(String name) {
        if (name == null || name.isBlank() || name.startsWith("/") || name.startsWith("\\")
                || name.matches("^[A-Za-z]:.*") || name.contains("\\")) {
            throw new IllegalArgumentException("Backup contains an unsafe file path.");
        }
        if (name.equals("Backups") || name.startsWith("Backups/")) {\n            throw new IllegalArgumentException("Backup archive must not contain its own backup directory.");\n        }\n        for (String segment : name.split("/")) {
            if (segment.isBlank() || ".".equals(segment) || "..".equals(segment)) {
                throw new IllegalArgumentException("Backup contains an unsafe file path.");
            }
        }
    }

    private static void verifyRestoredDirectory(Path directory, ObjectMapper mapper) {
        try {
            Path manifestPath = directory.resolve(MANIFEST_ENTRY);
            JsonNode manifest = mapper.readTree(manifestPath.toFile());
            if (manifest == null || !"MedPath LIS".equals(manifest.path("application").asText())
                    || manifest.path("schemaVersion").asInt(-1) != StorageManifestService.CURRENT_SCHEMA_VERSION) {
                throw new IOException("Restored storage manifest is invalid or unsupported.");
            }
            try (var paths = Files.walk(directory)) {
                for (Path path : paths.filter(Files::isRegularFile).toList()) {
                    String fileName = path.getFileName().toString().toLowerCase(java.util.Locale.ROOT);
                    if (fileName.endsWith(".xlsx")) {
                        try (Workbook workbook = WorkbookFactory.create(path.toFile())) {
                            if (workbook.getNumberOfSheets() < 1) {
                                throw new IOException("Restored workbook contains no worksheets: " + fileName);
                            }
                        }
                    } else if (fileName.endsWith(".pdf")) {
                        verifyPdf(path);
                    }
                }
            }
        } catch (IOException exception) {
            throw new LocalStorageException("Restored data verification failed.", exception);
        }
    }

    private static void verifyPdf(Path path) throws IOException {
        if (Files.size(path) < 10) throw new IOException("Restored PDF is empty or truncated.");
        try (var file = new java.io.RandomAccessFile(path.toFile(), "r")) {
            byte[] header = new byte[5];
            file.readFully(header);
            file.seek(Math.max(0, file.length() - 16));
            byte[] trailer = new byte[(int) Math.min(16, file.length())];
            file.readFully(trailer);
            String headerText = new String(header, java.nio.charset.StandardCharsets.US_ASCII);
            String trailerText = new String(trailer, java.nio.charset.StandardCharsets.US_ASCII);
            if (!"%PDF-".equals(headerText) || !trailerText.contains("%%EOF")) {
                throw new IOException("Restored PDF failed structural verification.");
            }
        }
    }

    private static void createPreRestoreBackup(Path root, Path backup) throws IOException {
        Path temporary = Files.createTempFile(backup.getParent(), ".medpath-pre-restore-", ".tmp");
        try {
            try (OutputStream output = Files.newOutputStream(temporary);
                 ZipOutputStream zip = new ZipOutputStream(output)) {
                Files.walkFileTree(root, new SimpleFileVisitor<>() {
                    @Override
                    public FileVisitResult preVisitDirectory(Path directory, BasicFileAttributes attributes) {
                        if (!directory.equals(root) && directory.getFileName().toString().equals("Backups")) {
                            return FileVisitResult.SKIP_SUBTREE;
                        }
                        return FileVisitResult.CONTINUE;
                    }

                    @Override
                    public FileVisitResult visitFile(Path file, BasicFileAttributes attributes) throws IOException {
                        if (!attributes.isRegularFile() || attributes.isSymbolicLink()
                                || file.getFileName().toString().endsWith(".tmp")
                                || file.getFileName().toString().endsWith(".lock")) {
                            return FileVisitResult.CONTINUE;
                        }
                        zip.putNextEntry(new ZipEntry(root.relativize(file).toString().replace('\\', '/')));
                        Files.copy(file, zip);
                        zip.closeEntry();
                        return FileVisitResult.CONTINUE;
                    }
                });
            }
            moveFile(temporary, backup);
            verifyPreRestoreBackup(backup);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    /** Reopens the safety archive and reads every entry to detect ZIP CRC errors before activation. */
    private static void verifyPreRestoreBackup(Path backup) throws IOException {
        boolean manifestFound = false;
        long expandedBytes = 0;
        int entries = 0;
        byte[] buffer = new byte[8192];
        try (ZipFile zip = new ZipFile(backup.toFile())) {
            var enumeration = zip.entries();
            while (enumeration.hasMoreElements()) {
                ZipEntry entry = enumeration.nextElement();
                if (++entries > MAX_ENTRIES) throw new IOException("Pre-restore backup contains too many entries.");
                if (MANIFEST_ENTRY.equals(entry.getName())) manifestFound = true;
                try (InputStream input = zip.getInputStream(entry)) {
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        expandedBytes += read;
                        if (expandedBytes > MAX_EXPANDED_BYTES) throw new IOException("Pre-restore backup exceeds the supported expanded size.");
                    }
                }
            }
        }
        if (!manifestFound) throw new IOException("Pre-restore backup does not contain the MedPath storage manifest.");
    }
    private static void moveDirectory(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException exception) {
            Files.move(source, target);
        }
    }

    private static void moveFile(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException exception) {
            Files.move(source, target);
        }
    }

    private static void deleteTree(Path root) throws IOException {
        if (Files.notExists(root)) return;
        Files.walkFileTree(root, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attributes) throws IOException {
                Files.deleteIfExists(file);
                return FileVisitResult.CONTINUE;
            }
            @Override
            public FileVisitResult postVisitDirectory(Path directory, IOException exception) throws IOException {
                if (exception != null) throw exception;
                Files.deleteIfExists(directory);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    public record RestoreResult(Path activeDirectory, Path preRestoreBackup,
                                Path rollbackDirectory, boolean verified, String message) {}
}
