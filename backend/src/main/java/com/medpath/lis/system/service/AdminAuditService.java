package com.medpath.lis.system.service;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.system.constants.AdminAuditConstants;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/** Persists the Phase 1 administrator audit trail in a local Excel workbook. */
@Service
public class AdminAuditService {
    private static final String[] HEADERS = {
            AdminAuditConstants.TIMESTAMP_HEADER,
            AdminAuditConstants.ACTOR_HEADER,
            AdminAuditConstants.ACTION_HEADER,
            AdminAuditConstants.MODULE_HEADER,
            AdminAuditConstants.DESCRIPTION_HEADER,
            AdminAuditConstants.STATUS_HEADER
    };

    private final Path root;
    private final CopyOnWriteArrayList<Consumer<AdminActivityEntry>> subscribers = new CopyOnWriteArrayList<>();

    public AdminAuditService(StorageProperties storage) {
        this.root = storage.getRoot().toAbsolutePath().normalize();
    }

    public synchronized AdminActivityEntry record(
            String actor, String action, String module, String description, String status) {
        String timestamp = Instant.now().toString();
        AdminActivityEntry entry = new AdminActivityEntry(
                timestamp,
                safeValue(actor, "administrator"),
                safeValue(action, "ADMIN_ACTION"),
                safeValue(module, "ADMIN"),
                safeValue(description, ""),
                AdminAuditConstants.STATUS_FAILED.equalsIgnoreCase(status)
                        ? AdminAuditConstants.STATUS_FAILED : AdminAuditConstants.STATUS_SUCCESS);

        try {
            Path auditFile = auditFile();
            Files.createDirectories(auditFile.getParent());
            if (Files.isSymbolicLink(auditFile.getParent())) {
                throw new IOException("Admin audit directory cannot be a symbolic link.");
            }

            try (XSSFWorkbook workbook = openWorkbook(auditFile)) {
                XSSFSheet sheet = workbook.getSheet(AdminAuditConstants.WORKSHEET_NAME);
                if (sheet == null) sheet = workbook.createSheet(AdminAuditConstants.WORKSHEET_NAME);
                if (sheet.getPhysicalNumberOfRows() == 0) writeHeaders(sheet);

                Row row = sheet.createRow(Math.max(0, sheet.getLastRowNum() + 1));
                row.createCell(0).setCellValue(entry.timestamp());
                row.createCell(1).setCellValue(entry.actor());
                row.createCell(2).setCellValue(entry.action());
                row.createCell(3).setCellValue(entry.module());
                row.createCell(4).setCellValue(entry.description());
                row.createCell(5).setCellValue(entry.status());

                Path temporary = Files.createTempFile(auditFile.getParent(), "admin-audit-", ".xlsx.tmp");
                try {
                    try (OutputStream output = Files.newOutputStream(temporary)) {
                        workbook.write(output);
                    }
                    moveSafely(temporary, auditFile);
                } finally {
                    Files.deleteIfExists(temporary);
                }
            }
            publish(entry);
            return entry;
        } catch (IOException error) {
            throw new IllegalStateException("Administrator activity could not be persisted.", error);
        }
    }

    /** Subscribe to persisted audit events. The returned handle removes the subscriber. */
    public AutoCloseable subscribe(Consumer<AdminActivityEntry> subscriber) {
        subscribers.add(subscriber);
        return () -> subscribers.remove(subscriber);
    }

    private void publish(AdminActivityEntry entry) {
        for (Consumer<AdminActivityEntry> subscriber : subscribers) {
            try {
                subscriber.accept(entry);
            } catch (RuntimeException ignored) {
                // A disconnected activity viewer must never fail the audited operation.
            }
        }
    }

    public synchronized List<AdminActivityEntry> findRecent() {
        List<AdminActivityEntry> entries = new ArrayList<>();
        Path auditFile = auditFile();
        if (Files.exists(auditFile, LinkOption.NOFOLLOW_LINKS)) {
            if (Files.isSymbolicLink(auditFile)) {
                throw new IllegalStateException("Admin audit workbook cannot be a symbolic link.");
            }
            try (InputStream input = Files.newInputStream(auditFile);
                 XSSFWorkbook workbook = new XSSFWorkbook(input)) {
                XSSFSheet sheet = workbook.getSheet(AdminAuditConstants.WORKSHEET_NAME);
                if (sheet != null) {
                    DataFormatter formatter = new DataFormatter();
                    for (int index = sheet.getLastRowNum(); index >= 1; index--) {
                        Row row = sheet.getRow(index);
                        if (row == null) continue;
                        String timestamp = cellValue(row, 0, formatter);
                        if (timestamp.isBlank()) continue;
                        entries.add(new AdminActivityEntry(
                                timestamp,
                                cellValue(row, 1, formatter),
                                cellValue(row, 2, formatter),
                                cellValue(row, 3, formatter),
                                cellValue(row, 4, formatter),
                                cellValue(row, 5, formatter)));
                    }
                }
            } catch (IOException error) {
                throw new IllegalStateException("Administrator activity could not be read.", error);
            }
        }

        entries.addAll(readLegacyResetEntries(Integer.MAX_VALUE - entries.size()));
        return entries.stream()
                .sorted(Comparator.comparing(AdminActivityEntry::timestamp).reversed())
                .toList();
    }


    public synchronized AdminActivityPage findPage(int page, int size, String search, String module,
                                                     String status, String from, String to) {
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size, 100));
        String term = search == null ? "" : search.trim().toLowerCase();
        String moduleFilter = module == null ? "" : module.trim();
        String statusFilter = status == null ? "" : status.trim();
        String fromFilter = from == null ? "" : from.trim();
        String toFilter = to == null ? "" : to.trim();
        List<AdminActivityEntry> filtered = findRecent().stream()
                .filter(entry -> term.isEmpty()
                        || entry.actor().toLowerCase().contains(term)
                        || entry.action().toLowerCase().contains(term)
                        || entry.module().toLowerCase().contains(term)
                        || entry.description().toLowerCase().contains(term))
                .filter(entry -> moduleFilter.isEmpty() || entry.module().equalsIgnoreCase(moduleFilter))
                .filter(entry -> statusFilter.isEmpty() || entry.status().equalsIgnoreCase(statusFilter))
                .filter(entry -> fromFilter.isEmpty() || entry.timestamp().compareTo(fromFilter) >= 0)
                .filter(entry -> toFilter.isEmpty() || entry.timestamp().compareTo(toFilter + "T23:59:59.999Z") <= 0)
                .toList();
        int total = filtered.size();
        int start = Math.min(total, safePage * safeSize);
        int end = Math.min(total, start + safeSize);
        return new AdminActivityPage(filtered.subList(start, end), safePage, safeSize, total,
                total == 0 ? 0 : (int) Math.ceil((double) total / safeSize));
    }

    private List<AdminActivityEntry> readLegacyResetEntries(int remainingCapacity) {
        if (remainingCapacity <= 0) return List.of();
        Path legacy = root.resolve(StorageConstants.SYSTEM_DIRECTORY)
                .resolve("data-reset-audit.log").normalize();
        if (!legacy.startsWith(root) || Files.isSymbolicLink(legacy)
                || !Files.isRegularFile(legacy, LinkOption.NOFOLLOW_LINKS)) return List.of();
        try {
            List<AdminActivityEntry> entries = new ArrayList<>();
            List<String> lines = Files.readAllLines(legacy);
            for (int index = lines.size() - 1; index >= 0 && entries.size() < remainingCapacity; index--) {
                String[] parts = lines.get(index).split("\\s+\\|\\s+", 3);
                if (parts.length == 0 || parts[0].isBlank()) continue;
                String actor = parts.length > 1 && parts[1].startsWith("actor=")
                        ? parts[1].substring("actor=".length()) : "administrator";
                String deleted = parts.length > 2 && parts[2].startsWith("deletedFiles=")
                        ? parts[2].substring("deletedFiles=".length()) : "0";
                entries.add(new AdminActivityEntry(parts[0], actor, "TEST_DATA_RESET", "DATA_MANAGEMENT",
                        "Test data reset completed; " + deleted + " files removed.", AdminAuditConstants.STATUS_SUCCESS));
            }
            return entries;
        } catch (IOException error) {
            throw new IllegalStateException("Legacy administrator activity could not be read.", error);
        }
    }

    private XSSFWorkbook openWorkbook(Path auditFile) throws IOException {
        if (Files.exists(auditFile, LinkOption.NOFOLLOW_LINKS)) {
            if (Files.isSymbolicLink(auditFile) || !Files.isRegularFile(auditFile, LinkOption.NOFOLLOW_LINKS)) {
                throw new IOException("Admin audit path is not a regular file.");
            }
            try (InputStream input = Files.newInputStream(auditFile)) {
                return new XSSFWorkbook(input);
            }
        }
        return new XSSFWorkbook();
    }

    private void writeHeaders(XSSFSheet sheet) {
        Row header = sheet.createRow(0);
        for (int index = 0; index < HEADERS.length; index++) {
            header.createCell(index).setCellValue(HEADERS[index]);
        }
    }

    private String cellValue(Row row, int column, DataFormatter formatter) {
        return row.getCell(column) == null ? "" : formatter.formatCellValue(row.getCell(column));
    }

    private Path auditFile() {
        Path directory = root.resolve(StorageConstants.SYSTEM_DIRECTORY).normalize();
        Path file = directory.resolve(AdminAuditConstants.AUDIT_FILE_NAME).normalize();
        if (!directory.startsWith(root) || !file.startsWith(root)) {
            throw new IllegalStateException("Configured admin audit path is invalid.");
        }
        if (Files.isSymbolicLink(root) || Files.isSymbolicLink(directory)) {
            throw new IllegalStateException("Configured admin audit path cannot contain symbolic links.");
        }
        return file;
    }

    private void moveSafely(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException error) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private String safeValue(String value, String fallback) {
        if (value == null || value.isBlank()) return fallback;
        return value.replaceAll("[\\r\\n\\t]", " ").trim();
    }

    public record AdminActivityEntry(
            String timestamp, String actor, String action, String module, String description, String status) {}

    public record AdminActivityPage(List<AdminActivityEntry> content, int page, int size,
                                    int totalElements, int totalPages) {}
}
