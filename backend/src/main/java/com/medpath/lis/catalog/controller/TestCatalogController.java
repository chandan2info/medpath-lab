package com.medpath.lis.catalog.controller;

import com.medpath.lis.catalog.domain.model.TestDefinition;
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
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/test-catalog")
public class TestCatalogController {
    private final TestCatalogService catalog;
    private final ExcelTestCatalogRepository excelRepository;
    private final ExcelTestPackageRepository packageRepository;

    public TestCatalogController(TestCatalogService catalog, ExcelTestCatalogRepository excelRepository,
                                 ExcelTestPackageRepository packageRepository) {
        this.catalog = catalog;
        this.excelRepository = excelRepository;
        this.packageRepository = packageRepository;
    }

    @GetMapping(value = "/master/template", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    @PreAuthorize("hasAuthority('TEST_CATALOG_MANAGE')")
    public org.springframework.http.ResponseEntity<byte[]> downloadTemplate() {
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook workbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
             java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            var sheet = workbook.createSheet("Tests");
            var header = sheet.createRow(0);
            String[] columns = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int index = 0; index < columns.length; index++) {
                header.createCell(index).setCellValue(columns[index]);
                sheet.setColumnWidth(index, 22 * 256);
            }
            workbook.write(output);
            return org.springframework.http.ResponseEntity.ok()
                    .header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION,
                            "attachment; filename=\"Test_Master_Template.xlsx\"")
                    .contentType(MediaType.parseMediaType(
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                    .body(output.toByteArray());
        } catch (java.io.IOException error) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Unable to generate the Test Master template.", error);
        }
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
    public ApiEnvelope<TestCatalogImportResponse> importMaster(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select a non-empty .xlsx workbook.");
        }
        if (file.getOriginalFilename() == null || !file.getOriginalFilename().toLowerCase().endsWith(".xlsx")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only .xlsx workbooks are supported.");
        }
        try {
            byte[] workbookBytes = file.getBytes();
            // Validate package mappings before promoting the Tests worksheet.
            packageRepository.validateUpload(new java.io.ByteArrayInputStream(workbookBytes));
            int imported = excelRepository.replaceFromUpload(new java.io.ByteArrayInputStream(workbookBytes));
            packageRepository.replaceFromUpload(new java.io.ByteArrayInputStream(workbookBytes));
            int active = catalog.findActive().size();
            return ApiEnvelope.of(new TestCatalogImportResponse(imported, active, true));
        } catch (IllegalArgumentException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, error.getMessage(), error);
        } catch (IOException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unable to read the uploaded workbook.", error);
        }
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
