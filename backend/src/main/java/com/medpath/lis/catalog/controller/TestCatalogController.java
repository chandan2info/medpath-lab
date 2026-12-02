package com.medpath.lis.catalog.controller;

import com.medpath.lis.catalog.model.TestCatalogDto;
import com.medpath.lis.catalog.repository.ExcelTestCatalogRepository;
import com.medpath.lis.patient.model.ApiEnvelope;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/test-catalog")
public class TestCatalogController {
    private final ExcelTestCatalogRepository catalog;
    public TestCatalogController(ExcelTestCatalogRepository catalog){this.catalog=catalog;}

    @GetMapping
    @PreAuthorize("hasAuthority('TEST_CATALOG_READ')")
    public ApiEnvelope<Map<String,Object>> list(){
        List<TestCatalogDto> items=catalog.findActive();
        return ApiEnvelope.of(Map.of("items",items,"nextCursor",""));
    }
}
