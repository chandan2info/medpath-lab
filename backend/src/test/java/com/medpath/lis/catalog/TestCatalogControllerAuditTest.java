package com.medpath.lis.catalog;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.catalog.controller.TestCatalogController;
import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.system.service.AdminAuditService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.any;

class TestCatalogControllerAuditTest {
    @TempDir Path temporaryDirectory;

    @Test
    void recordsAdministratorAndActionWhenTemplateIsDownloaded() {
        AdminAuditService auditService = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));
        TestCatalogController controller = new TestCatalogController(
                mock(TestCatalogService.class),
                mock(ExcelTestCatalogRepository.class),
                mock(ExcelTestPackageRepository.class),
                auditService);
        MedPathUser user = new MedPathUser(UUID.randomUUID(), "lab-admin", "Lab Administrator",
                "ADMINISTRATOR", "not-used", true);
        Authentication authentication = new UsernamePasswordAuthenticationToken(user, null, List.of());

        var response = controller.downloadTemplate(authentication);

        assertEquals(200, response.getStatusCode().value());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 0);

        var activity = auditService.findRecent().get(0);
        assertEquals("lab-admin", activity.actor());
        assertEquals("TEST_MASTER_TEMPLATE_DOWNLOAD", activity.action());
        assertEquals("TEST_MASTER", activity.module());
        assertEquals("SUCCESS", activity.status());
    }
    @Test
    void recordsSuccessfulTestMasterImport() throws Exception {
        AdminAuditService auditService = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));
        TestCatalogService catalog = mock(TestCatalogService.class);
        ExcelTestCatalogRepository excelRepository = mock(ExcelTestCatalogRepository.class);
        ExcelTestPackageRepository packageRepository = mock(ExcelTestPackageRepository.class);
        when(packageRepository.validateUpload(any(InputStream.class))).thenReturn(0);
        when(excelRepository.replaceFromUpload(any(InputStream.class))).thenReturn(1);
        when(catalog.findActive()).thenReturn(List.of(new TestDefinition(
                "CBC", "Complete Blood Count", "Haematology", 20000, 4, "EDTA", "Whole Blood", "None", true)));
        TestCatalogController controller = new TestCatalogController(
                catalog, excelRepository, packageRepository, auditService);
        MedPathUser user = new MedPathUser(UUID.randomUUID(), "lab-admin", "Lab Administrator",
                "ADMINISTRATOR", "not-used", true);
        Authentication authentication = new UsernamePasswordAuthenticationToken(user, null, List.of());

        byte[] workbookBytes;
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook workbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            var sheet = workbook.createSheet("Tests");
            var header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int index = 0; index < headers.length; index++) header.createCell(index).setCellValue(headers[index]);
            workbook.write(output);
            workbookBytes = output.toByteArray();
        }
        MockMultipartFile file = new MockMultipartFile("file", "Test_Master.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", workbookBytes);

        controller.importMaster(file, authentication);

        var activity = auditService.findRecent().get(0);
        assertEquals("TEST_MASTER_IMPORT", activity.action());
        assertEquals("lab-admin", activity.actor());
        assertEquals("SUCCESS", activity.status());
        assertTrue(activity.description().contains("1 tests"));
    }

}
