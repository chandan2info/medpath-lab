package com.medpath.lis.catalog;

import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class ExcelTestCatalogRepositoryTest {
    @TempDir Path tempDirectory;

    @Test
    void importsValidatedWorkbookAndReplacesCurrentCatalogue() throws Exception {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        byte[] workbookBytes;
        try (XSSFWorkbook workbook = new XSSFWorkbook(); java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Tests");
            Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            Row active = sheet.createRow(1);
            String[] values = {"GLU","Fasting glucose","Biochemistry","5500","3","Fluoride","Plasma","Fasting 8-10 hours","true"};
            for (int i = 0; i < values.length; i++) active.createCell(i).setCellValue(values[i]);
            workbook.write(output);
            workbookBytes = output.toByteArray();
        }

        assertEquals(1, catalog.replaceFromUpload(new java.io.ByteArrayInputStream(workbookBytes)));
        assertTrue(catalog.isConfigured());
        assertEquals(1, catalog.findActive().size());
        assertEquals("Fasting glucose", catalog.findById("GLU").orElseThrow().name());
    }

    @Test
    void invalidWorkbookDoesNotReplacePreviouslyConfiguredCatalogue() throws Exception {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        byte[] invalidWorkbook;
        try (XSSFWorkbook workbook = new XSSFWorkbook(); java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("WrongSheet");
            sheet.createRow(0).createCell(0).setCellValue("invalid");
            workbook.write(output);
            invalidWorkbook = output.toByteArray();
        }
        assertThrows(IllegalArgumentException.class,
                () -> catalog.replaceFromUpload(new java.io.ByteArrayInputStream(invalidWorkbook)));
        assertFalse(catalog.isConfigured());
    }

    @Test
    void rejectsDuplicateTestIdsAndNegativePrices() throws Exception {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        byte[] duplicateWorkbook;
        try (XSSFWorkbook workbook = new XSSFWorkbook(); java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Tests");
            Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            String[] values = {"CBC","Complete blood count","Haematology","-1","4","EDTA","Whole blood","None","true"};
            Row first = sheet.createRow(1);
            for (int i = 0; i < values.length; i++) first.createCell(i).setCellValue(values[i]);
            Row second = sheet.createRow(2);
            for (int i = 0; i < values.length; i++) second.createCell(i).setCellValue(values[i]);
            workbook.write(output);
            duplicateWorkbook = output.toByteArray();
        }
        assertThrows(IllegalArgumentException.class,
                () -> catalog.replaceFromUpload(new java.io.ByteArrayInputStream(duplicateWorkbook)));
        assertFalse(catalog.isConfigured());
    }

    @Test
    void rejectsMissingTestMasterInsteadOfSeedingDemoTests() {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());

        var error = assertThrows(ExcelTestCatalogRepository.TestCatalogWorkbookException.class, catalog::findActive);

        assertTrue(error.getMessage().contains("Test master workbook is missing"));
        assertFalse(tempDirectory.resolve("Configuration/Test_Master.xlsx").toFile().exists());
    }

    @Test
    void returnsEmptyCatalogueWhenWorkbookHasNoActiveTests() throws Exception {
        Path directory = tempDirectory.resolve("Configuration");
        Files.createDirectories(directory);
        try (XSSFWorkbook workbook = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(directory.resolve("Test_Master.xlsx"))) {
            Sheet sheet = workbook.createSheet("Tests");
            Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            Row inactive = sheet.createRow(1);
            String[] values = {"OLD","Inactive test","Legacy","1000","1","Tube","Blood","None","false"};
            for (int i = 0; i < values.length; i++) inactive.createCell(i).setCellValue(values[i]);
            workbook.write(out);
        }

        assertTrue(new ExcelTestCatalogRepository(tempDirectory.toString()).findActive().isEmpty());
    }

    @Test
    void readsActiveTestsAndIgnoresInactiveRowsFromConfiguredWorkbook() throws Exception {
        Path directory = tempDirectory.resolve("Configuration");
        Files.createDirectories(directory);
        try (XSSFWorkbook workbook = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(directory.resolve("Test_Master.xlsx"))) {
            Sheet sheet = workbook.createSheet("Tests");
            Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            Row active = sheet.createRow(1);
            String[] values = {"CBC","Complete blood count","Haematology","20000","4","EDTA","Whole blood","None","true"};
            for (int i = 0; i < values.length; i++) active.createCell(i).setCellValue(values[i]);
            Row inactive = sheet.createRow(2);
            String[] inactiveValues = {"OLD","Inactive test","Legacy","1000","1","Tube","Blood","None","false"};
            for (int i = 0; i < inactiveValues.length; i++) inactive.createCell(i).setCellValue(inactiveValues[i]);
            workbook.write(out);
        }

        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        assertEquals(1, catalog.findActive().size());
        assertEquals(20000, catalog.findById("CBC").orElseThrow().pricePaise());
        assertTrue(catalog.findById("OLD").isEmpty());
    }

    @Test
    void preservesAdditionalWorksheetsAndFormattingWhenImportingWorkbook() throws Exception {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        byte[] workbookBytes;
        try (XSSFWorkbook workbook = new XSSFWorkbook(); java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            Sheet testsSheet = workbook.createSheet("Tests");
            Row header = testsSheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            Row active = testsSheet.createRow(1);
            String[] values = {"CBC","Complete blood count","Haematology","20000","4","EDTA","Whole blood","None","true"};
            for (int i = 0; i < values.length; i++) active.createCell(i).setCellValue(values[i]);

            Sheet packages = workbook.createSheet("Packages");
            packages.createRow(0).createCell(0).setCellValue("packageId");
            packages.createRow(1).createCell(0).setCellValue("FULL_BODY");
            var style = workbook.createCellStyle();
            style.setDataFormat(workbook.createDataFormat().getFormat("@"));
            packages.getRow(1).getCell(0).setCellStyle(style);

            workbook.write(output);
            workbookBytes = output.toByteArray();
        }

        assertEquals(1, catalog.replaceFromUpload(new java.io.ByteArrayInputStream(workbookBytes)));
        try (var input = Files.newInputStream(catalog.templatePath()); XSSFWorkbook stored = new XSSFWorkbook(input)) {
            assertNotNull(stored.getSheet("Packages"));
            assertEquals("FULL_BODY", stored.getSheet("Packages").getRow(1).getCell(0).getStringCellValue());
            assertEquals("Tests", stored.getSheetAt(0).getSheetName());
            assertEquals("Packages", stored.getSheetAt(1).getSheetName());
        }
    }

    @Test
    void invalidUploadDoesNotChangePreviouslyImportedWorkbook() throws Exception {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        byte[] valid = buildWorkbook("CBC", "Complete blood count", "Haematology", "20000", "4", "true");
        catalog.replaceFromUpload(new java.io.ByteArrayInputStream(valid));
        byte[] before = Files.readAllBytes(catalog.templatePath());

        byte[] invalid = buildWorkbook("CBC", "Complete blood count", "Haematology", "-1", "4", "true");
        assertThrows(IllegalArgumentException.class,
                () -> catalog.replaceFromUpload(new java.io.ByteArrayInputStream(invalid)));

        assertArrayEquals(before, Files.readAllBytes(catalog.templatePath()));
        assertEquals(1, catalog.findActive().size());
    }

    private byte[] buildWorkbook(String id, String name, String category, String price, String tat, String active)
            throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook();
             java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("Tests");
            Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            Row row = sheet.createRow(1);
            String[] values = {id, name, category, price, tat, "EDTA", "Whole blood", "None", active};
            for (int i = 0; i < values.length; i++) row.createCell(i).setCellValue(values[i]);
            workbook.write(output);
            return output.toByteArray();
        }
    }

}
