package com.medpath.lis.patient.repository.infrastructure.excel;

import com.medpath.lis.common.constants.StorageConstants;

import com.medpath.lis.common.constants.IdentifierFormatConstants;
import com.medpath.lis.patient.constants.PatientConstants;

import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.PatientRepository;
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
public class ExcelPatientRepository implements PatientRepository {
    private static final String[] HEADERS = {
            "id","patientCode","givenName","familyName","dateOfBirth","administrativeSex","mobile","email","bloodGroup","address","version","createdAt","updatedAt","idempotencyKey"
    };
    private final Path workbookPath;
    private final Path legacyWorkbookPath;

    @Autowired
    public ExcelPatientRepository(StorageProperties storage) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, PatientConstants.WORKBOOK_FILE_NAME);
        this.legacyWorkbookPath = storage.resolve(PatientConstants.LEGACY_DIRECTORY_NAME, PatientConstants.LEGACY_WORKBOOK_FILE_NAME);
        migrateLegacyWorkbookIfPresent();
    }

    public ExcelPatientRepository(String root) {
        this(new StorageProperties(root));
    }

    private void migrateLegacyWorkbookIfPresent() {
        if (Files.exists(workbookPath) || !Files.exists(legacyWorkbookPath)) return;
        try {
            Files.createDirectories(workbookPath.getParent());
            try { Files.move(legacyWorkbookPath, workbookPath, StandardCopyOption.ATOMIC_MOVE); }
            catch (AtomicMoveNotSupportedException ex) { Files.move(legacyWorkbookPath, workbookPath); }
        } catch (Exception ex) {
            throw new PatientWorkbookException("Unable to migrate the existing patient workbook to the standard data folder.", ex);
        }
    }

    public synchronized Patient create(PatientRegistration request) { return create(request, UUID.randomUUID().toString()); }

    public synchronized Patient create(PatientRegistration request, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new IllegalArgumentException("Idempotency-Key is required.");
        List<List<String>> rows = readRows();
        Optional<List<String>> duplicate = rows.stream().filter(row -> row.size() > 13 && row.get(13).equals(idempotencyKey)).findFirst();
        if (duplicate.isPresent()) {
            List<String> prior = duplicate.get();
            if (!prior.get(2).equals(clean(request.givenName())) || !prior.get(3).equals(clean(request.familyName())) ||
                    !prior.get(4).equals(clean(request.dateOfBirth())) || !prior.get(5).equals(clean(request.administrativeSex())) ||
                    !prior.get(6).equals(clean(request.mobile())) || !prior.get(7).equals(clean(request.email())) ||
                    !prior.get(8).equals(clean(request.bloodGroup())) || !prior.get(9).equals(clean(request.address())))
                throw new IllegalArgumentException("Idempotency key was reused with different patient details.");
            return toDomain(prior);
        }
        List<Patient> patients = rows.stream().map(this::toDomain).toList();
        String mobile = clean(request.mobile());
        if (!mobile.isBlank() && patients.stream().anyMatch(p -> mobile.equals(p.mobile())))
            throw new DuplicatePatientException("A patient with this mobile number already exists.");
        int sequence = patients.stream().map(Patient::patientCode)
                .filter(code -> code != null && code.startsWith(PatientConstants.PATIENT_CODE_PREFIX + YearMonth.now().format(IdentifierFormatConstants.YEAR_MONTH_FORMATTER)))
                .mapToInt(code -> { try { return Integer.parseInt(code.substring(code.lastIndexOf('-') + 1)); } catch (Exception ex) { return 0; } })
                .max().orElse(0) + 1;
        String code = PatientConstants.PATIENT_CODE_PREFIX + YearMonth.now().format(IdentifierFormatConstants.YEAR_MONTH_FORMATTER) + "-" + String.format(IdentifierFormatConstants.SEQUENCE_NUMBER_FORMAT, sequence);
        Patient dto = new Patient(UUID.randomUUID().toString(), code, clean(request.givenName()),
                clean(request.familyName()), clean(request.dateOfBirth()), clean(request.administrativeSex()),
                mobile, clean(request.email()), clean(request.bloodGroup()), clean(request.address()), 1);
        rows.add(new ArrayList<>(List.of(dto.id(), dto.patientCode(), dto.givenName(), dto.familyName(),
                dto.dateOfBirth(), dto.administrativeSex(), dto.mobile(), dto.email(), dto.bloodGroup(), dto.address(), "1",
                java.time.Instant.now().toString(), java.time.Instant.now().toString(), idempotencyKey)));
        writeRows(rows);
        return dto;
    }

    public synchronized List<Patient> findAll() { return readRows().stream().map(this::toDomain).toList(); }
    public synchronized Optional<Patient> findById(String id) {
        return findAll().stream().filter(p -> p.id().equals(id) || p.patientCode().equalsIgnoreCase(id)).findFirst();
    }

    public synchronized Optional<Patient> update(String id, PatientRegistration request, long expectedVersion) {
        List<List<String>> rows = readRows();
        for (List<String> row : rows) {
            if (row.get(0).equals(id) || row.get(1).equalsIgnoreCase(id)) {
                long version = Long.parseLong(row.get(10));
                if (version != expectedVersion) throw new StalePatientVersionException();
                String mobile = clean(request.mobile());
                if (!mobile.isBlank() && rows.stream().anyMatch(other -> other != row && mobile.equals(clean(other.get(6)))))
                    throw new DuplicatePatientException("A patient with this mobile number already exists.");
                row.set(2, clean(request.givenName())); row.set(3, clean(request.familyName()));
                row.set(4, clean(request.dateOfBirth())); row.set(5, clean(request.administrativeSex()));
                row.set(6, mobile); row.set(7, clean(request.email())); row.set(8, clean(request.bloodGroup()));
                row.set(9, clean(request.address())); row.set(10, Long.toString(version + 1));
                row.set(12, java.time.Instant.now().toString());
                writeRows(rows);
                return Optional.of(toDomain(row));
            }
        }
        return Optional.empty();
    }

    private List<List<String>> readRows() {
        if (!Files.exists(workbookPath)) return new ArrayList<>();
        try (InputStream in = Files.newInputStream(workbookPath); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = workbook.getSheet(PatientConstants.WORKSHEET_NAME);
            if (sheet == null) return new ArrayList<>();
            List<List<String>> rows = new ArrayList<>();
            for (int i = 1; i <= sheet.getLastRowNum(); i++) {
                Row r = sheet.getRow(i); if (r == null) continue;
                List<String> values = new ArrayList<>();
                for (int c = 0; c < HEADERS.length; c++) values.add(cellText(r.getCell(c)));
                if (!values.get(0).isBlank()) rows.add(values);
            }
            return rows;
        } catch (Exception ex) { throw new PatientWorkbookException("Unable to read patient workbook.", ex); }
    }

    private void writeRows(List<List<String>> rows) {
        try {
            Files.createDirectories(workbookPath.getParent());
            Path temp = Files.createTempFile(workbookPath.getParent(), "patients-", ".xlsx.tmp");
            try {
                try (Workbook workbook = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(temp)) {
                    Sheet sheet = workbook.createSheet(PatientConstants.WORKSHEET_NAME);
                    Row header = sheet.createRow(0);
                    for (int c = 0; c < HEADERS.length; c++) header.createCell(c).setCellValue(HEADERS[c]);
                    int index = 1;
                    for (List<String> values : rows) {
                        Row row = sheet.createRow(index++);
                        for (int c = 0; c < HEADERS.length; c++) row.createCell(c).setCellValue(c < values.size() ? values.get(c) : "");
                    }
                    workbook.write(out);
                }
                try { Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
                catch (AtomicMoveNotSupportedException ex) { Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING); }
            } finally { Files.deleteIfExists(temp); }
        } catch (Exception ex) { throw new PatientWorkbookException("Unable to save patient workbook.", ex); }
    }

    private Patient toDomain(List<String> r) {
        return new Patient(r.get(0), r.get(1), r.get(2), r.get(3), r.get(4), r.get(5), r.get(6), r.get(7), r.get(8), r.get(9), Long.parseLong(r.get(10)));
    }
    private String cellText(Cell cell) { return cell == null ? "" : new DataFormatter().formatCellValue(cell).trim(); }
    private String clean(String value) { return value == null ? "" : value.trim(); }

    public static class DuplicatePatientException extends com.medpath.lis.common.exception.BusinessConflictException { public DuplicatePatientException(String m) { super(m); } }
    public static class StalePatientVersionException extends com.medpath.lis.common.exception.BusinessConflictException { public StalePatientVersionException() { super("The patient record has changed. Reload it before updating."); } }
    public static class PatientWorkbookException extends com.medpath.lis.common.exception.LocalStorageException { public PatientWorkbookException(String m, Throwable c) { super(m,c); } }
}
