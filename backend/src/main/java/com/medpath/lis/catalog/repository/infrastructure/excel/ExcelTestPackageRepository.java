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
    private static final String FILE_NAME = "Test_Packages.xlsx";
    private static final String SHEET_NAME = "Packages";
    private static final String[] HEADERS = {"id", "name", "testIds", "active"};
    private final Path workbookPath;
    private final TestCatalogRepository catalog;

    public ExcelTestPackageRepository(StorageProperties storage, TestCatalogRepository catalog) {
        this.workbookPath = storage.resolve(StorageConstants.CONFIGURATION_DIRECTORY, FILE_NAME);
        this.catalog = catalog;
    }

    @Override
    public synchronized List<TestPackageDefinition> findActive() {
        if (!Files.exists(workbookPath)) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException(
                    "Test package workbook is missing. Create Configuration/Test_Packages.xlsx and configure the package master before taking orders.", null);
        }
        Set<String> activeTestIds = new HashSet<>();
        catalog.findActive().forEach(test -> activeTestIds.add(test.id()));
        return readRows().stream().map(this::toDomain)
                .filter(TestPackageDefinition::active)
                .filter(pkg -> !pkg.testIds().isEmpty() && activeTestIds.containsAll(pkg.testIds()))
                .toList();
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
        List<String> ids = Arrays.stream(row.get(2).split(",")).map(String::trim).filter(value -> !value.isBlank()).distinct().toList();
        if (ids.isEmpty()) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Package " + row.get(0) + " must contain at least one test.", null);
        }
        return new TestPackageDefinition(row.get(0), row.get(1), ids, Boolean.parseBoolean(row.get(3)));
    }
}
