package com.medpath.lis.catalog.controller;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.system.service.AdminAuditService;
import com.medpath.lis.catalog.model.dto.TestCatalogDto;
import com.medpath.lis.catalog.model.dto.TestCatalogImportResponse;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import org.springframework.http.MediaType;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.io.IOException;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/test-catalog")
public class TestCatalogController {
    private final TestCatalogService catalog;
    private final ExcelTestCatalogRepository excelRepository;
    private final ExcelTestPackageRepository packageRepository;
    private final AdminAuditService auditService;

    public TestCatalogController(TestCatalogService catalog, ExcelTestCatalogRepository excelRepository,
                                 ExcelTestPackageRepository packageRepository, AdminAuditService auditService) {
        this.catalog = catalog;
        this.excelRepository = excelRepository;
        this.packageRepository = packageRepository;
        this.auditService = auditService;
    }


    @GetMapping("/master/template")
    @PreAuthorize("hasAuthority('TEST_CATALOG_MANAGE')")
    public org.springframework.http.ResponseEntity<byte[]> downloadTemplate(Authentication authentication) {
        byte[] workbookBytes;
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook workbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
             java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            var tests = workbook.createSheet("Tests");
            String[] testHeaders = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            var testHeader = tests.createRow(0);
            for (int i = 0; i < testHeaders.length; i++) testHeader.createCell(i).setCellValue(testHeaders[i]);
            var packages = workbook.createSheet("Packages");
            String[] packageHeaders = {"id","name","category","description","pricePaise","tatHours","active"};
            var packageHeader = packages.createRow(0);
            for (int i = 0; i < packageHeaders.length; i++) packageHeader.createCell(i).setCellValue(packageHeaders[i]);
            var packageTests = workbook.createSheet("PackageTests");
            String[] packageTestHeaders = {"packageId","testId","required"};
            var packageTestHeader = packageTests.createRow(0);
            for (int i = 0; i < packageTestHeaders.length; i++) packageTestHeader.createCell(i).setCellValue(packageTestHeaders[i]);
            workbook.write(output);
            workbookBytes = output.toByteArray();
        } catch (java.io.IOException | RuntimeException error) {
            auditService.record(actorName(authentication), "TEST_MASTER_TEMPLATE_DOWNLOAD", "TEST_MASTER",
                    "Test Master workbook template download failed: " + safeMessage(error), "FAILED");
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to generate Test Master template.", error);
        }

        auditService.record(actorName(authentication), "TEST_MASTER_TEMPLATE_DOWNLOAD", "TEST_MASTER",
                "Downloaded Test Master workbook template.", "SUCCESS");
        return org.springframework.http.ResponseEntity.ok()
                .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\\\"Test_Master_Template.xlsx\\\"")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(workbookBytes);
    }

    @GetMapping("/master/status")
    @PreAuthorize("hasAuthority('TEST_CATALOG_MANAGE')")
    public ApiEnvelope<TestCatalogImportResponse> status() {
        boolean configured = excelRepository.isConfigured();
        int active = configured ? catalog.findActive().size() : 0;
        return ApiEnvelope.of(new TestCatalogImportResponse(0, active, configured));
    }

    @PostMapping(value = "/master/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('TEST_CATALOG_MANAGE')")
    public ApiEnvelope<TestCatalogImportResponse> importMaster(
            @RequestParam("file") MultipartFile file, Authentication authentication) {
        TestCatalogImportResponse result;
        try {
            if (file == null || file.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select a non-empty .xlsx workbook.");
            }
            if (file.getOriginalFilename() == null || !file.getOriginalFilename().toLowerCase().endsWith(".xlsx")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only .xlsx workbooks are supported.");
            }
            byte[] workbookBytes = file.getBytes();
            // Validate every sheet before the test repository atomically replaces the shared workbook.
            packageRepository.validateUpload(new java.io.ByteArrayInputStream(workbookBytes));
            int imported = excelRepository.replaceFromUpload(new java.io.ByteArrayInputStream(workbookBytes));
            int active = catalog.findActive().size();
            result = new TestCatalogImportResponse(imported, active, true);
        } catch (ResponseStatusException error) {
            auditService.record(actorName(authentication), "TEST_MASTER_IMPORT", "TEST_MASTER",
                    "Test Master import failed: " + safeMessage(error), "FAILED");
            throw error;
        } catch (IOException error) {
            auditService.record(actorName(authentication), "TEST_MASTER_IMPORT", "TEST_MASTER",
                    "Test Master import failed: " + safeMessage(error), "FAILED");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unable to read the uploaded workbook.", error);
        } catch (RuntimeException error) {
            auditService.record(actorName(authentication), "TEST_MASTER_IMPORT", "TEST_MASTER",
                    "Test Master import failed: " + safeMessage(error), "FAILED");
            if (error instanceof IllegalArgumentException) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, error.getMessage(), error);
            }
            throw error;
        }

        auditService.record(actorName(authentication), "TEST_MASTER_IMPORT", "TEST_MASTER",
                "Imported " + result.importedRows() + " tests; " + result.activeTests()
                        + " active tests are now configured.", "SUCCESS");
        return ApiEnvelope.of(result);
    }

    private String actorName(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof MedPathUser user) {
            return user.username();
        }
        return authentication == null ? "administrator" : authentication.getName();
    }

    private String safeMessage(Exception error) {
        return error.getMessage() == null || error.getMessage().isBlank()
                ? error.getClass().getSimpleName() : error.getMessage().replaceAll("[\\r\\n\\t]", " ");
    }

    @GetMapping
    @PreAuthorize("hasAuthority('TEST_CATALOG_READ')")
    public ApiEnvelope<PageResponse<TestCatalogDto>> list() {
        return ApiEnvelope.of(new PageResponse<>(
                catalog.findActive().stream().map(this::toDto).toList(), ""));
    }

    private TestCatalogDto toDto(TestDefinition test) {
        return new TestCatalogDto(test.id(), test.name(), test.category(), test.pricePaise(), test.tatHours(),
                test.tubeType(), test.sampleType(), test.preparation(), test.active());
    }
}
