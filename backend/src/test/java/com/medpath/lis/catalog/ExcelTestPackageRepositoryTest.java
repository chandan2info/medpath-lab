package com.medpath.lis.catalog;

import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import com.medpath.lis.common.config.StorageProperties;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class ExcelTestPackageRepositoryTest {
    @TempDir Path tempDirectory;

    private ExcelTestCatalogRepository createTestMaster() throws Exception {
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

    private byte[] packageWorkbook(String[][] packages, String[][] mappings) throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            Sheet tests = workbook.createSheet("Tests");
            String[] testHeaders = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            Row testHeader = tests.createRow(0);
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
                for (int c = 0; c < testRows[r].length; c++) row.createCell(c).setCellValue(testRows[r][c]);
            }
            Sheet packageSheet = workbook.createSheet("Packages");
            String[] packageHeaders = {"id","name","category","description","pricePaise","tatHours","active"};
            Row packageHeader = packageSheet.createRow(0);
            for (int i = 0; i < packageHeaders.length; i++) packageHeader.createCell(i).setCellValue(packageHeaders[i]);
            for (int r = 0; r < packages.length; r++) {
                Row row = packageSheet.createRow(r + 1);
                for (int c = 0; c < packages[r].length; c++) row.createCell(c).setCellValue(packages[r][c]);
            }
            Sheet mappingSheet = workbook.createSheet("PackageTests");
            String[] mappingHeaders = {"packageId","testId","required"};
            Row mappingHeader = mappingSheet.createRow(0);
            for (int i = 0; i < mappingHeaders.length; i++) mappingHeader.createCell(i).setCellValue(mappingHeaders[i]);
            for (int r = 0; r < mappings.length; r++) {
                Row row = mappingSheet.createRow(r + 1);
                for (int c = 0; c < mappings[r].length; c++) row.createCell(c).setCellValue(mappings[r][c]);
            }
            workbook.write(output);
            return output.toByteArray();
        }
    }

    @Test
    void treatsMissingPackageWorksheetsAsNoConfiguredPackages() throws Exception {
        createTestMaster();
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));
        assertTrue(packages.findActive().isEmpty());
    }

    @Test
    void readsPackageDefinitionsAndSeparateTestMappings() throws Exception {
        var catalog = createTestMaster();
        byte[] workbook = packageWorkbook(new String[][] {
            {"PKG-CBC", "CBC Package", "Health Checkup", "CBC screening", "30000", "6", "true"},
            {"PKG-DIA", "Diabetes Package", "Health Checkup", "Diabetes screening", "65000", "8", "true"},
            {"PKG-OLD", "Legacy Package", "Health Checkup", "Inactive test", "10000", "8", "false"},
            {"PKG-OFF", "Disabled Package", "Health Checkup", "Disabled", "10000", "8", "false"}
        }, new String[][] {
            {"PKG-CBC", "CBC", "true"},
            {"PKG-DIA", "HBA", "true"},
            {"PKG-DIA", "GLU", "true"},
            {"PKG-DIA", "LIP", "false"},
            {"PKG-OLD", "CBC", "true"}
        });
        Path path = tempDirectory.resolve("Configuration/Test_Master.xlsx");
        Files.write(path, workbook);
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));

        var active = packages.findActive();

        assertEquals(2, active.size());
        assertTrue(active.stream().anyMatch(item -> item.id().equals("PKG-DIA")
                && item.testIds().equals(java.util.List.of("HBA", "GLU", "LIP"))));
        Set<String> activeTestIds = catalog.findActive().stream().map(test -> test.id()).collect(Collectors.toSet());
        assertTrue(active.stream().flatMap(item -> item.testIds().stream()).allMatch(activeTestIds::contains));
    }

    @Test
    void rejectsUnknownTestReferencesBeforeImport() throws Exception {
        createTestMaster();
        byte[] invalid = packageWorkbook(new String[][] {
            {"PKG-BAD", "Invalid package", "Health Checkup", "Bad mapping", "10000", "8", "true"}
        }, new String[][] {{"PKG-BAD", "DOES-NOT-EXIST", "true"}});
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));
        assertThrows(IllegalArgumentException.class,
                () -> packages.validateUpload(new ByteArrayInputStream(invalid)));
    }

    @Test
    void rejectsActivePackageWithoutPackageTestRows() throws Exception {
        createTestMaster();
        byte[] invalid = packageWorkbook(new String[][] {
            {"PKG-EMPTY", "Empty Package", "Health Checkup", "No mapping", "10000", "8", "true"}
        }, new String[0][]);
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()));
        assertThrows(IllegalArgumentException.class,
                () -> packages.validateUpload(new ByteArrayInputStream(invalid)));
    }
}
