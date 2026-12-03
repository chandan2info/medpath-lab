package com.medpath.lis.catalog.repository.infrastructure.excel;

import com.medpath.lis.catalog.domain.model.TestPackageDefinition;
import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.catalog.repository.TestPackageRepository;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.nio.file.*;
import java.util.*;

@Repository
public class ExcelTestPackageRepository implements TestPackageRepository {
    private static final String FILE_NAME = "Test_Master.xlsx";
    private static final String SHEET_NAME = "Packages";
    private static final String[] HEADERS = {"id", "name", "testIds", "active"};
    private final Path workbookPath;

    public ExcelTestPackageRepository(StorageProperties storage, TestCatalogRepository catalog) {
        this.workbookPath = storage.resolve(StorageConstants.CONFIGURATION_DIRECTORY, FILE_NAME);

    }

    /** Validate package mappings without changing the configured package workbook. */
    public synchronized void validateUpload(InputStream upload) {
        Objects.requireNonNull(upload, "upload");
        Set<String> activeTestIds = new HashSet<>();
        try (Workbook workbook = new XSSFWorkbook(upload)) {
            Sheet testsSheet = workbook.getSheet("Tests");
            if (testsSheet == null) throw new IllegalArgumentException("Workbook must contain a 'Tests' worksheet.");
            DataFormatter testFormatter = new DataFormatter();
            for (int rowIndex = 1; rowIndex <= testsSheet.getLastRowNum(); rowIndex++) {
                Row testRow = testsSheet.getRow(rowIndex);
                if (testRow == null) continue;
                String testId = testFormatter.formatCellValue(testRow.getCell(0)).trim();
                String active = testFormatter.formatCellValue(testRow.getCell(8)).trim();
                if (!testId.isBlank() && active.equalsIgnoreCase("true")) activeTestIds.add(testId.toUpperCase(Locale.ROOT));
            }
            Sheet sheet = workbook.getSheet(SHEET_NAME);
            if (sheet == null) return;
            DataFormatter formatter = new DataFormatter();
            Row header = sheet.getRow(0);
            if (header == null) throw new IllegalArgumentException("Packages header row is missing.");
            for (int i = 0; i < HEADERS.length; i++) {
                String actual = formatter.formatCellValue(header.getCell(i)).trim();
                if (!HEADERS[i].equalsIgnoreCase(actual))
                    throw new IllegalArgumentException("Packages column " + (i + 1) + " must be '" + HEADERS[i] + "'.");
            }
            Set<String> ids = new HashSet<>();
            for (int rowIndex = 1; rowIndex <= sheet.getLastRowNum(); rowIndex++) {
                Row row = sheet.getRow(rowIndex);
                if (row == null) continue;
                String id = formatter.formatCellValue(row.getCell(0)).trim();
                String name = formatter.formatCellValue(row.getCell(1)).trim();
                String testIdsText = formatter.formatCellValue(row.getCell(2)).trim();
                String active = formatter.formatCellValue(row.getCell(3)).trim();
                if (id.isBlank() && name.isBlank() && testIdsText.isBlank() && active.isBlank()) continue;
                if (id.isBlank() || name.isBlank() || testIdsText.isBlank())
                    throw new IllegalArgumentException("Package row " + (rowIndex + 1) + " requires id, name and testIds.");
                if (!active.equalsIgnoreCase("true") && !active.equalsIgnoreCase("false"))
                    throw new IllegalArgumentException("Package row " + (rowIndex + 1) + ": active must be true or false.");
                if (!ids.add(id.toUpperCase(Locale.ROOT))) throw new IllegalArgumentException("Duplicate package ID '" + id + "'.");
                List<String> testIds = Arrays.stream(testIdsText.split(",")).map(String::trim).filter(v -> !v.isBlank()).distinct().toList();
                if (testIds.isEmpty()) throw new IllegalArgumentException("Package '" + id + "' must contain at least one test.");
                for (String testId : testIds) if (!activeTestIds.contains(testId.toUpperCase(Locale.ROOT)))
                    throw new IllegalArgumentException("Package '" + id + "' references unknown or inactive test '" + testId + "'.");
            }
        } catch (IllegalArgumentException error) { throw error; }
        catch (Exception error) { throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Unable to validate test package workbook.", error); }
    }

    /** Imports the Packages worksheet from the uploaded Test Master workbook. */
    public synchronized int replaceFromUpload(InputStream upload) {
        Objects.requireNonNull(upload, "upload");
        Path parent = workbookPath.getParent();
        Path temporary = null;
        try {
            Files.createDirectories(parent);
            Set<String> activeTestIds = new HashSet<>();
            try (Workbook workbook = new XSSFWorkbook(upload)) {
                Sheet testsSheet = workbook.getSheet("Tests");
                if (testsSheet != null) {
                    DataFormatter testFormatter = new DataFormatter();
                    for (int rowIndex = 1; rowIndex <= testsSheet.getLastRowNum(); rowIndex++) {
                        Row testRow = testsSheet.getRow(rowIndex);
                        if (testRow == null) continue;
                        String testId = testFormatter.formatCellValue(testRow.getCell(0)).trim();
                        String active = testFormatter.formatCellValue(testRow.getCell(8)).trim();
                        if (!testId.isBlank() && active.equalsIgnoreCase("true")) activeTestIds.add(testId.toUpperCase(Locale.ROOT));
                    }
                }
                Sheet sheet = workbook.getSheet(SHEET_NAME);
                if (sheet == null) {
                    // A missing Packages sheet explicitly clears optional packages.
                    try (Workbook empty = new XSSFWorkbook()) {
                        Sheet emptySheet = empty.createSheet(SHEET_NAME);
                        Row header = emptySheet.createRow(0);
                        for (int i = 0; i < HEADERS.length; i++) header.createCell(i).setCellValue(HEADERS[i]);
                        temporary = Files.createTempFile(parent, "Test_Packages-", ".xlsx");
                        try (var out = Files.newOutputStream(temporary)) { empty.write(out); }
                    }
                } else {
                    DataFormatter formatter = new DataFormatter();
                    Row header = sheet.getRow(0);
                    if (header == null) throw new IllegalArgumentException("Packages header row is missing.");
                    String[] expected = {"id", "name", "testIds", "active"};
                    for (int i = 0; i < expected.length; i++) {
                        String actual = formatter.formatCellValue(header.getCell(i)).trim();
                        if (!expected[i].equalsIgnoreCase(actual)) {
                            throw new IllegalArgumentException("Packages column " + (i + 1) + " must be '" + expected[i] + "'.");
                        }
                    }
                    Set<String> packageIds = new HashSet<>();
                    for (int rowIndex = 1; rowIndex <= sheet.getLastRowNum(); rowIndex++) {
                        Row row = sheet.getRow(rowIndex);
                        if (row == null) continue;
                        String id = formatter.formatCellValue(row.getCell(0)).trim();
                        String name = formatter.formatCellValue(row.getCell(1)).trim();
                        String testIdsText = formatter.formatCellValue(row.getCell(2)).trim();
                        String active = formatter.formatCellValue(row.getCell(3)).trim();
                        if (id.isBlank() && name.isBlank() && testIdsText.isBlank() && active.isBlank()) continue;
                        if (id.isBlank() || name.isBlank() || testIdsText.isBlank())
                            throw new IllegalArgumentException("Package row " + (rowIndex + 1) + " requires id, name and testIds.");
                        if (!active.equalsIgnoreCase("true") && !active.equalsIgnoreCase("false"))
                            throw new IllegalArgumentException("Package row " + (rowIndex + 1) + ": active must be true or false.");
                        if (!packageIds.add(id.toUpperCase(Locale.ROOT)))
                            throw new IllegalArgumentException("Duplicate package ID '" + id + "'.");
                        List<String> testIds = Arrays.stream(testIdsText.split(","))
                                .map(String::trim).filter(value -> !value.isBlank()).distinct().toList();
                        if (testIds.isEmpty()) throw new IllegalArgumentException("Package '" + id + "' must contain at least one test.");
                        for (String testId : testIds) {
                            if (!activeTestIds.contains(testId.toUpperCase(Locale.ROOT)))
                                throw new IllegalArgumentException("Package '" + id + "' references unknown or inactive test '" + testId + "'.");
                        }
                    }
                    temporary = Files.createTempFile(parent, "Test_Packages-", ".xlsx");
                    try (var out = Files.newOutputStream(temporary, StandardOpenOption.TRUNCATE_EXISTING)) { workbook.write(out); }
                }
            }
            try { Files.move(temporary, workbookPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
            catch (AtomicMoveNotSupportedException ignored) { Files.move(temporary, workbookPath, StandardCopyOption.REPLACE_EXISTING); }
            return findActive().size();
        } catch (IllegalArgumentException error) { throw error; }
        catch (Exception error) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Unable to import test package workbook.", error);
        } finally {
            if (temporary != null) try { Files.deleteIfExists(temporary); } catch (Exception ignored) { }
        }
    }

    public synchronized boolean isConfigured() { return Files.isRegularFile(workbookPath); }

    @Override
    public synchronized List<TestPackageDefinition> findActive() {
        // Packages are optional in Phase 1. A missing package master means
        // no configured packages, not a failed test-catalogue or order workflow.
        if (!Files.exists(workbookPath)) return List.of();
        Set<String> activeTestIds = new HashSet<>();
        loadActiveTestIds(activeTestIds);
        return readRows().stream().map(this::toDomain)
                .filter(TestPackageDefinition::active)
                .filter(pkg -> !pkg.testIds().isEmpty() && pkg.testIds().stream().allMatch(id -> activeTestIds.contains(id.toUpperCase(Locale.ROOT))))
                .toList();
    }

    private void loadActiveTestIds(Set<String> ids) {
        Path testMaster = workbookPath.getParent().resolve("Test_Master.xlsx");
        if (!Files.isRegularFile(testMaster)) return;
        try (InputStream in = Files.newInputStream(testMaster); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet tests = workbook.getSheet("Tests");
            if (tests == null) return;
            DataFormatter formatter = new DataFormatter();
            for (int rowIndex = 1; rowIndex <= tests.getLastRowNum(); rowIndex++) {
                Row row = tests.getRow(rowIndex);
                if (row == null) continue;
                String id = formatter.formatCellValue(row.getCell(0)).trim();
                String active = formatter.formatCellValue(row.getCell(8)).trim();
                if (!id.isBlank() && active.equalsIgnoreCase("true")) ids.add(id.toUpperCase(Locale.ROOT));
            }
        } catch (Exception error) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Unable to validate package test references.", error);
        }
    }

    private List<List<String>> readRows() {
        try (InputStream in = Files.newInputStream(workbookPath); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = workbook.getSheet(SHEET_NAME);
            if (sheet == null) return List.of();
            DataFormatter formatter = new DataFormatter();
            List<List<String>> rows = new ArrayList<>();
            for (int i = 1; i <= sheet.getLastRowNum(); i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                List<String> values = new ArrayList<>();
                for (int col = 0; col < HEADERS.length; col++)
                    values.add(formatter.formatCellValue(row.getCell(col)).trim());
                if (!values.get(0).isBlank()) rows.add(values);
            }
            return rows;
        } catch (Exception ex) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Unable to read test package workbook.", ex);
        }
    }

    private TestPackageDefinition toDomain(List<String> row) {
        if (row.size() < HEADERS.length || row.get(0).isBlank() || row.get(1).isBlank()) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Test package workbook contains an invalid package row.", null);
        }
        if (!row.get(3).equalsIgnoreCase("true") && !row.get(3).equalsIgnoreCase("false")) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Package " + row.get(0) + " has an invalid active value.", null);
        }
        List<String> ids = Arrays.stream(row.get(2).split(",")).map(String::trim).filter(value -> !value.isBlank()).distinct().toList();
        if (ids.isEmpty()) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Package " + row.get(0) + " must contain at least one test.", null);
        }
        return new TestPackageDefinition(row.get(0), row.get(1), ids, Boolean.parseBoolean(row.get(3)));
    }
}
