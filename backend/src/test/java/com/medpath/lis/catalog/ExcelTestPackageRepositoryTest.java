package com.medpath.lis.catalog;

import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import com.medpath.lis.common.config.StorageProperties;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class ExcelTestPackageRepositoryTest {
    @TempDir Path tempDirectory;

    private ExcelTestCatalogRepository configuredCatalog() throws Exception {
        Path directory = tempDirectory.resolve("Configuration");
        Files.createDirectories(directory);
        Path workbookPath = directory.resolve("Test_Master.xlsx");
        try (XSSFWorkbook workbook = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(workbookPath)) {
            Sheet sheet = workbook.createSheet("Tests");
            Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            String[][] tests = {
                {"CBC","Complete blood count","Haematology","20000","4","EDTA","Whole blood","None","true"},
                {"HBA","HbA1c","Biochemistry","40000","4","EDTA","Whole blood","None","true"},
                {"GLU","Glucose","Biochemistry","12000","2","Grey","Plasma","Fasting","true"},
                {"LIP","Lipid profile","Biochemistry","45000","6","SST","Serum","Fasting","true"},
                {"OLD","Inactive test","Legacy","1000","1","Tube","Blood","None","false"}
            };
            for (int r = 0; r < tests.length; r++) {
                Row row = sheet.createRow(r + 1);
                for (int c = 0; c < tests[r].length; c++) row.createCell(c).setCellValue(tests[r][c]);
            }
            workbook.write(out);
        }
        return new ExcelTestCatalogRepository(tempDirectory.toString());
    }

    private void createPackageWorkbook(String[][] packages) throws Exception {
        Path directory = tempDirectory.resolve("Configuration");
        Files.createDirectories(directory);
        Path path = directory.resolve("Test_Master.xlsx");
        XSSFWorkbook workbook;
        if (Files.exists(path)) {
            try (var in = Files.newInputStream(path)) { workbook = new XSSFWorkbook(in); }
        } else {
            workbook = new XSSFWorkbook();
            Sheet tests = workbook.createSheet("Tests");
            Row testHeader = tests.createRow(0);
            String[] testHeaders = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < testHeaders.length; i++) testHeader.createCell(i).setCellValue(testHeaders[i]);
            String[][] testRows = {
                {"CBC","Complete blood count","Haematology","20000","4","EDTA","Whole blood","None","true"},
                {"HBA","HbA1c","Biochemistry","40000","4","EDTA","Whole blood","None","true"},
                {"GLU","Glucose","Biochemistry","12000","2","Grey","Plasma","Fasting","true"},
                {"LIP","Lipid profile","Biochemistry","45000","6","SST","Serum","Fasting","true"},
                {"OLD","Inactive test","Legacy","1000","1","Tube","Blood","None","false"}
            };
            for (int r = 0; r < testRows.length; r++) {
                Row row = tests.createRow(r + 1);
                for (int col = 0; col < testRows[r].length; col++) row.createCell(col).setCellValue(testRows[r][col]);
            }
        }
        Sheet existing = workbook.getSheet("Packages");
        if (existing != null) workbook.removeSheetAt(workbook.getSheetIndex(existing));
        Sheet sheet = workbook.createSheet("Packages");
        Row header = sheet.createRow(0);
        String[] headers = {"id", "name", "testIds", "active"};
        for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
        for (int r = 0; r < packages.length; r++) {
            Row row = sheet.createRow(r + 1);
            for (int col = 0; col < packages[r].length; col++) row.createCell(col).setCellValue(packages[r][col]);
        }
        try (workbook; OutputStream out = Files.newOutputStream(path)) { workbook.write(out); }
    }

    @Test
    void treatsMissingPackageMasterAsNoConfiguredPackages() throws Exception {
        var catalog = configuredCatalog();
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));

        assertTrue(packages.findActive().isEmpty());
        assertFalse(tempDirectory.resolve("Configuration/Test_Packages.xlsx").toFile().exists());
    }

    @Test
    void returnsOnlyConfiguredPackagesWithActiveTests() throws Exception {
        var catalog = configuredCatalog();
        createPackageWorkbook(new String[][] {
            {"PKG-CBC", "CBC Package", "CBC", "true"},
            {"PKG-DIA", "Diabetes Package", "HBA,GLU,LIP", "true"},
            {"PKG-OLD", "Legacy Package", "OLD", "true"},
            {"PKG-OFF", "Disabled Package", "CBC", "false"}
        });
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));

        var active = packages.findActive();

        assertEquals(2, active.size());
        assertTrue(active.stream().anyMatch(item -> item.id().equals("PKG-DIA")
                && item.testIds().equals(java.util.List.of("HBA", "GLU", "LIP"))));
        Set<String> activeTestIds = catalog.findActive().stream().map(test -> test.id()).collect(Collectors.toSet());
        assertTrue(active.stream().flatMap(item -> item.testIds().stream()).allMatch(activeTestIds::contains));
    }

    @Test
    void rejectsPackageRowsWithoutTests() throws Exception {
        var catalog = configuredCatalog();
        createPackageWorkbook(new String[][] {{"PKG-EMPTY", "Empty Package", "", "true"}});
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));

        assertThrows(ExcelTestCatalogRepository.TestCatalogWorkbookException.class, packages::findActive);
    }
}
