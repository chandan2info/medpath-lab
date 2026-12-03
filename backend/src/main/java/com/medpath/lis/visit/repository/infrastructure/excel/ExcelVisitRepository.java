package com.medpath.lis.visit.repository.infrastructure.excel;

import com.medpath.lis.visit.domain.model.VisitStatus;

import com.medpath.lis.common.constants.StorageConstants;

import com.medpath.lis.common.constants.IdentifierFormatConstants;
import com.medpath.lis.visit.constants.VisitConstants;

import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.patient.domain.model.Patient;

import com.medpath.lis.visit.repository.VisitRepository;

import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.domain.model.Visit;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import com.medpath.lis.common.config.StorageProperties;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.time.YearMonth;
import java.util.*;

@Repository
public class ExcelVisitRepository implements VisitRepository {
    private static final String[] HEADERS = {
            "id", "visitCode", "patientId", "visitType", "referringDoctor", "fastingStatus",
            "collectionMethod", "clinicalNotes", "medications", "collectionAddress", "collectionDate",
            "collectionTime", "collectionInstructions", "status", "createdAt", "version", "idempotencyKey"
    };

    private final Path workbookPath;
    private final PatientRepository patients;

    @Autowired
    public ExcelVisitRepository(StorageProperties storage, PatientRepository patients) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, VisitConstants.WORKBOOK_FILE_NAME);
        this.patients = patients;
    }

    public ExcelVisitRepository(String root, PatientRepository patients) {
        this(new StorageProperties(root), patients);
    }

    public synchronized Visit create(VisitRegistration request) { return create(request, UUID.randomUUID().toString()); }

    public synchronized Visit create(VisitRegistration request, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new IllegalArgumentException("Idempotency-Key is required.");
        if (patients.findById(request.patientId()).isEmpty()) {
            throw new UnknownPatientException("The selected patient does not exist.");
        }
        List<List<String>> rows = readRows();
        Optional<List<String>> duplicate = rows.stream().filter(row -> row.size() > 16 && row.get(16).equals(idempotencyKey)).findFirst();
        if (duplicate.isPresent()) {
            List<String> prior = duplicate.get();
            if (!prior.get(2).equals(request.patientId()) || !prior.get(3).equals(clean(request.visitType())) ||
                    !prior.get(4).equals(clean(request.referringDoctor())) || !prior.get(5).equals(clean(request.fastingStatus())) ||
                    !prior.get(6).equals(clean(request.collectionMethod())) || !prior.get(7).equals(clean(request.clinicalNotes())) ||
                    !prior.get(8).equals(clean(request.medications())) || !prior.get(9).equals(clean(request.collectionAddress())) ||
                    !prior.get(10).equals(clean(request.collectionDate())) || !prior.get(11).equals(clean(request.collectionTime())) ||
                    !prior.get(12).equals(clean(request.collectionInstructions())))
                throw new IllegalArgumentException("Idempotency key was reused with different visit details.");
            return toDto(prior);
        }
        String prefix = VisitConstants.VISIT_CODE_PREFIX + YearMonth.now().format(IdentifierFormatConstants.YEAR_MONTH_FORMATTER);
        int sequence = rows.stream().map(row -> row.get(1))
                .filter(code -> code.startsWith(prefix))
                .mapToInt(code -> {
                    try { return Integer.parseInt(code.substring(code.lastIndexOf('-') + 1)); }
                    catch (RuntimeException ex) { return 0; }
                }).max().orElse(0) + 1;
        String id = UUID.randomUUID().toString();
        String code = prefix + "-" + String.format(IdentifierFormatConstants.SEQUENCE_NUMBER_FORMAT, sequence);
        String createdAt = java.time.Instant.now().toString();
        Visit visit = new Visit(id, code, request.patientId(), clean(request.visitType()),
                clean(request.referringDoctor()), clean(request.fastingStatus()), clean(request.collectionMethod()),
                clean(request.clinicalNotes()), clean(request.medications()), clean(request.collectionAddress()),
                clean(request.collectionDate()), clean(request.collectionTime()), clean(request.collectionInstructions()),
                VisitStatus.REGISTERED.value(), createdAt, 1);
        rows.add(new ArrayList<>(List.of(id, code, visit.patientId(), visit.visitType(), visit.referringDoctor(),
                visit.fastingStatus(), visit.collectionMethod(), visit.clinicalNotes(), visit.medications(),
                visit.collectionAddress(), visit.collectionDate(), visit.collectionTime(), visit.collectionInstructions(),
                visit.status(), createdAt, "1", idempotencyKey)));
        writeRows(rows);
        return visit;
    }

    public synchronized List<Visit> findByPatientId(String patientId) {
        return readRows().stream().filter(row -> row.get(2).equals(patientId)).map(this::toDto).toList();
    }

    public synchronized List<Visit> findAll() {
        return readRows().stream().map(this::toDto).toList();
    }

    public synchronized Optional<Visit> findById(String id) {
        return readRows().stream().filter(row -> row.get(0).equals(id) || row.get(1).equalsIgnoreCase(id))
                .map(this::toDto).findFirst();
    }

    private List<List<String>> readRows() {
        if (!Files.exists(workbookPath)) return new ArrayList<>();
        try (InputStream in = Files.newInputStream(workbookPath); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = workbook.getSheet(VisitConstants.WORKSHEET_NAME);
            if (sheet == null) return new ArrayList<>();
            List<List<String>> rows = new ArrayList<>();
            for (int i = 1; i <= sheet.getLastRowNum(); i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                List<String> values = new ArrayList<>();
                for (int c = 0; c < HEADERS.length; c++) values.add(cellText(row.getCell(c)));
                if (!values.get(0).isBlank()) rows.add(values);
            }
            return rows;
        } catch (Exception ex) {
            throw new VisitWorkbookException("Unable to read visit workbook.", ex);
        }
    }

    private void writeRows(List<List<String>> rows) {
        try {
            Files.createDirectories(workbookPath.getParent());
            Path temp = Files.createTempFile(workbookPath.getParent(), "visits-", ".xlsx.tmp");
            try {
                try (Workbook workbook = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(temp)) {
                    Sheet sheet = workbook.createSheet(VisitConstants.WORKSHEET_NAME);
                    Row header = sheet.createRow(0);
                    for (int c = 0; c < HEADERS.length; c++) header.createCell(c).setCellValue(HEADERS[c]);
                    int index = 1;
                    for (List<String> values : rows) {
                        Row row = sheet.createRow(index++);
                        for (int c = 0; c < HEADERS.length; c++)
                            row.createCell(c).setCellValue(c < values.size() ? values.get(c) : "");
                    }
                    workbook.write(out);
                }
                try { Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
                catch (AtomicMoveNotSupportedException ex) {
                    Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING);
                }
            } finally {
                Files.deleteIfExists(temp);
            }
        } catch (Exception ex) {
            throw new VisitWorkbookException("Unable to save visit workbook.", ex);
        }
    }

    private Visit toDto(List<String> row) {
        return new Visit(row.get(0), row.get(1), row.get(2), row.get(3), row.get(4), row.get(5),
                row.get(6), row.get(7), row.get(8), row.get(9), row.get(10), row.get(11), row.get(12),
                row.get(13), row.get(14), Long.parseLong(row.get(15)));
    }

    private String cellText(Cell cell) {
        return cell == null ? "" : new DataFormatter().formatCellValue(cell).trim();
    }

    private String clean(String value) { return value == null ? "" : value.trim(); }

    public static class UnknownPatientException extends com.medpath.lis.common.exception.ResourceNotFoundException {
        public UnknownPatientException(String message) { super(message); }
    }
    public static class VisitWorkbookException extends com.medpath.lis.common.exception.LocalStorageException {
        public VisitWorkbookException(String message, Throwable cause) { super(message, cause); }
    }
}
