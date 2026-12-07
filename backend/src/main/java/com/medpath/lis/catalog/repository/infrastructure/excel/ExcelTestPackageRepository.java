package com.medpath.lis.catalog.repository.infrastructure.excel;

import com.medpath.lis.catalog.domain.model.TestPackageDefinition;
import com.medpath.lis.catalog.repository.TestPackageRepository;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Reads package definitions and their test mappings from the same Test_Master.xlsx
 * workbook used by the test catalogue. The test catalogue repository owns writes;
 * this repository validates package data before that single atomic workbook replace.
 */
@Repository
public class ExcelTestPackageRepository implements TestPackageRepository {
    private static final String FILE_NAME = "Test_Master.xlsx";
    private static final String PACKAGES_SHEET = "Packages";
    private static final String PACKAGE_TESTS_SHEET = "PackageTests";
    private static final String TESTS_SHEET = "Tests";
    private final Path workbookPath;

    public ExcelTestPackageRepository(StorageProperties storage) {
        this.workbookPath = storage.resolve(StorageConstants.CONFIGURATION_DIRECTORY, FILE_NAME);
    }

    /** Validate all package rows and references in the uploaded workbook without writing it. */
    public synchronized int validateUpload(InputStream upload) {
        Objects.requireNonNull(upload, "upload");
        try (Workbook workbook = new XSSFWorkbook(upload)) {
            Map<String, Boolean> activeTests = readActiveTests(workbook);
            Map<String, PackageRow> packages = readPackages(workbook);
            Map<String, List<String>> mappings = readPackageTests(workbook, packages, activeTests);
            return (int) packages.values().stream()
                    .filter(PackageRow::active)
                    .filter(pkg -> mappings.containsKey(normalize(pkg.id())))
                    .count();
        } catch (IllegalArgumentException error) {
            throw error;
        } catch (Exception error) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException(
                    "Unable to validate package worksheets in Test Master workbook.", error);
        }
    }

    @Override
    public synchronized List<TestPackageDefinition> findActive() {
        if (!Files.isRegularFile(workbookPath)) return List.of();
        try (InputStream input = Files.newInputStream(workbookPath);
             Workbook workbook = new XSSFWorkbook(input)) {
            Map<String, Boolean> activeTests = readActiveTests(workbook);
            Map<String, PackageRow> packages = readPackages(workbook);
            Map<String, List<String>> mappings = readPackageTests(workbook, packages, activeTests);
            return packages.values().stream()
                    .filter(PackageRow::active)
                    .map(pkg -> new TestPackageDefinition(pkg.id(), pkg.name(),
                            mappings.getOrDefault(normalize(pkg.id()), List.of()), true))
                    .filter(pkg -> !pkg.testIds().isEmpty())
                    .toList();
        } catch (IllegalArgumentException error) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException(error.getMessage(), error);
        } catch (Exception error) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException(
                    "Unable to read package worksheets from Test Master workbook.", error);
        }
    }

    private Map<String, Boolean> readActiveTests(Workbook workbook) {
        Sheet sheet = workbook.getSheet(TESTS_SHEET);
        if (sheet == null) throw new IllegalArgumentException("Test Master workbook must contain a Tests worksheet.");
        DataFormatter formatter = new DataFormatter();
        Row header = sheet.getRow(0);
        Map<String, Integer> columns = headerColumns(header, formatter);
        requireHeaders(columns, List.of("id", "active"), TESTS_SHEET);
        Map<String, Boolean> active = new HashMap<>();
        for (int i = 1; i <= sheet.getLastRowNum(); i++) {
            Row row = sheet.getRow(i);
            if (row == null) continue;
            String id = cell(formatter, row, columns.get("id"));
            String enabled = cell(formatter, row, columns.get("active"));
            if (id.isBlank()) continue;
            if (!isBoolean(enabled)) throw new IllegalArgumentException("Tests row " + (i + 1) + ": active must be true or false.");
            String key = normalize(id);
            if (active.putIfAbsent(key, Boolean.parseBoolean(enabled)) != null)
                throw new IllegalArgumentException("Duplicate test ID '" + id + "'.");
        }
        return active;
    }

    private Map<String, PackageRow> readPackages(Workbook workbook) {
        Sheet sheet = workbook.getSheet(PACKAGES_SHEET);
        if (sheet == null) return Map.of(); // Packages are optional.
        DataFormatter formatter = new DataFormatter();
        Map<String, Integer> columns = headerColumns(sheet.getRow(0), formatter);
        requireHeaders(columns, List.of("id", "name", "active"), PACKAGES_SHEET);
        Map<String, PackageRow> result = new LinkedHashMap<>();
        for (int i = 1; i <= sheet.getLastRowNum(); i++) {
            Row row = sheet.getRow(i);
            if (row == null) continue;
            String id = cell(formatter, row, columns.get("id"));
            String name = cell(formatter, row, columns.get("name"));
            String active = cell(formatter, row, columns.get("active"));
            if (id.isBlank() && name.isBlank() && active.isBlank()) continue;
            if (id.isBlank() || name.isBlank())
                throw new IllegalArgumentException("Packages row " + (i + 1) + " requires id and name.");
            if (!isBoolean(active))
                throw new IllegalArgumentException("Package " + id + " has an invalid active value; use TRUE or FALSE.");
            String key = normalize(id);
            if (result.putIfAbsent(key, new PackageRow(id, name, Boolean.parseBoolean(active))) != null)
                throw new IllegalArgumentException("Duplicate package ID '" + id + "'.");
        }
        return result;
    }

    private Map<String, List<String>> readPackageTests(Workbook workbook,
                                                         Map<String, PackageRow> packages,
                                                         Map<String, Boolean> activeTests) {
        Sheet sheet = workbook.getSheet(PACKAGE_TESTS_SHEET);
        if (sheet == null) {
            if (packages.values().stream().anyMatch(PackageRow::active))
                throw new IllegalArgumentException("Active packages require a PackageTests worksheet with packageId, testId and required columns.");
            // Backward compatibility with the earlier four-column Packages format.
            Sheet legacy = workbook.getSheet(PACKAGES_SHEET);
            if (legacy == null) return Map.of();
            DataFormatter formatter = new DataFormatter();
            Map<String, Integer> columns = headerColumns(legacy.getRow(0), formatter);
            Integer testIdsColumn = columns.get("testids");
            if (testIdsColumn == null) return Map.of();
            Map<String, List<String>> result = new LinkedHashMap<>();
            for (int i = 1; i <= legacy.getLastRowNum(); i++) {
                Row row = legacy.getRow(i);
                if (row == null) continue;
                String packageId = cell(formatter, row, columns.get("id"));
                if (packageId.isBlank()) continue;
                List<String> ids = splitIds(cell(formatter, row, testIdsColumn));
                validateMappings(packageId, ids, packages, activeTests);
                result.put(normalize(packageId), ids);
            }
            return result;
        }
        DataFormatter formatter = new DataFormatter();
        Map<String, Integer> columns = headerColumns(sheet.getRow(0), formatter);
        requireHeaders(columns, List.of("packageid", "testid", "required"), PACKAGE_TESTS_SHEET);
        Map<String, LinkedHashSet<String>> collected = new LinkedHashMap<>();
        for (int i = 1; i <= sheet.getLastRowNum(); i++) {
            Row row = sheet.getRow(i);
            if (row == null) continue;
            String packageId = cell(formatter, row, columns.get("packageid"));
            String testId = cell(formatter, row, columns.get("testid"));
            String required = cell(formatter, row, columns.get("required"));
            if (packageId.isBlank() && testId.isBlank() && required.isBlank()) continue;
            if (packageId.isBlank() || testId.isBlank())
                throw new IllegalArgumentException("PackageTests row " + (i + 1) + " requires packageId and testId.");
            if (!isBoolean(required))
                throw new IllegalArgumentException("PackageTests row " + (i + 1) + ": required must be TRUE or FALSE.");
            String packageKey = normalize(packageId);
            String testKey = normalize(testId);
            if (!packages.containsKey(packageKey))
                throw new IllegalArgumentException("PackageTests row " + (i + 1) + " references unknown package '" + packageId + "'.");
            if (!Boolean.TRUE.equals(activeTests.get(testKey)))
                throw new IllegalArgumentException("Package '" + packageId + "' references unknown or inactive test '" + testId + "'.");
            if (!collected.computeIfAbsent(packageKey, ignored -> new LinkedHashSet<>()).add(testId))
                throw new IllegalArgumentException("Duplicate mapping for package '" + packageId + "' and test '" + testId + "'.");
        }
        Map<String, List<String>> result = new LinkedHashMap<>();
        collected.forEach((key, ids) -> result.put(key, List.copyOf(ids)));
        for (PackageRow pkg : packages.values()) {
            if (pkg.active() && !result.containsKey(normalize(pkg.id())))
                throw new IllegalArgumentException("Active package '" + pkg.id() + "' must contain at least one test.");
        }
        return result;
    }

    private void validateMappings(String packageId, List<String> ids,
                                  Map<String, PackageRow> packages, Map<String, Boolean> activeTests) {
        if (!packages.containsKey(normalize(packageId)))
            throw new IllegalArgumentException("Package mapping references unknown package '" + packageId + "'.");
        if (ids.isEmpty()) throw new IllegalArgumentException("Package '" + packageId + "' must contain at least one test.");
        for (String id : ids) {
            if (!Boolean.TRUE.equals(activeTests.get(normalize(id))))
                throw new IllegalArgumentException("Package '" + packageId + "' references unknown or inactive test '" + id + "'.");
        }
    }

    private Map<String, Integer> headerColumns(Row header, DataFormatter formatter) {
        if (header == null) throw new IllegalArgumentException("Worksheet header row is missing.");
        Map<String, Integer> columns = new HashMap<>();
        for (Cell cell : header) {
            String value = formatter.formatCellValue(cell).trim().toLowerCase(Locale.ROOT);
            if (!value.isBlank() && columns.putIfAbsent(value, cell.getColumnIndex()) != null)
                throw new IllegalArgumentException("Duplicate worksheet column '" + value + "'.");
        }
        return columns;
    }

    private void requireHeaders(Map<String, Integer> columns, List<String> required, String sheet) {
        for (String header : required) {
            if (!columns.containsKey(header))
                throw new IllegalArgumentException(sheet + " worksheet is missing required column '" + header + "'.");
        }
    }

    private String cell(DataFormatter formatter, Row row, Integer index) {
        return index == null ? "" : formatter.formatCellValue(row.getCell(index)).trim();
    }

    private List<String> splitIds(String value) {
        return Arrays.stream(value.split(",")).map(String::trim).filter(v -> !v.isBlank()).distinct().toList();
    }

    private boolean isBoolean(String value) {
        return "true".equalsIgnoreCase(value) || "false".equalsIgnoreCase(value);
    }

    private String normalize(String value) { return value.trim().toUpperCase(Locale.ROOT); }

    private record PackageRow(String id, String name, boolean active) {}
}
