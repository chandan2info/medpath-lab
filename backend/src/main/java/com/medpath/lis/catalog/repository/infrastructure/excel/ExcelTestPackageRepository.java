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
import java.io.OutputStream;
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
        if (!Files.exists(workbookPath)) writeRows(seedRows());
        Set<String> activeTestIds = new HashSet<>();
        catalog.findActive().forEach(test -> activeTestIds.add(test.id()));
        return readRows().stream().map(this::toDomain)
                .filter(TestPackageDefinition::active)
                .filter(pkg -> !pkg.testIds().isEmpty() && activeTestIds.containsAll(pkg.testIds()))
                .toList();
    }

    private List<List<String>> seedRows() {
        return List.of(
            List.of("PKG-DIA", "Diabetes Package", "HBA,GLU,LIP", "true"),
            List.of("PKG-KID", "Kidney Package", "KFT,URI,UCR", "true"),
            List.of("PKG-THY", "Thyroid Package", "TSH,FT3", "true"),
            List.of("PKG-WEL", "Wellness Package", "CBC,LFT,KFT,LIP,TSH", "true")
        );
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

    private void writeRows(List<List<String>> rows) {
        try {
            Files.createDirectories(workbookPath.getParent());
            Path temp = Files.createTempFile(workbookPath.getParent(), "test-packages-", ".xlsx.tmp");
            try {
                try (Workbook workbook = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(temp)) {
                    Sheet sheet = workbook.createSheet(SHEET_NAME);
                    Row header = sheet.createRow(0);
                    for (int col = 0; col < HEADERS.length; col++) header.createCell(col).setCellValue(HEADERS[col]);
                    int index = 1;
                    for (List<String> values : rows) {
                        Row row = sheet.createRow(index++);
                        for (int col = 0; col < HEADERS.length; col++) row.createCell(col).setCellValue(values.get(col));
                    }
                    workbook.write(out);
                }
                try { Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
                catch (AtomicMoveNotSupportedException ex) { Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING); }
            } finally { Files.deleteIfExists(temp); }
        } catch (Exception ex) {
            throw new ExcelTestCatalogRepository.TestCatalogWorkbookException("Unable to create test package workbook.", ex);
        }
    }

    private TestPackageDefinition toDomain(List<String> row) {
        List<String> ids = Arrays.stream(row.get(2).split(",")).map(String::trim).filter(value -> !value.isBlank()).toList();
        return new TestPackageDefinition(row.get(0), row.get(1), ids, Boolean.parseBoolean(row.get(3)));
    }
}
