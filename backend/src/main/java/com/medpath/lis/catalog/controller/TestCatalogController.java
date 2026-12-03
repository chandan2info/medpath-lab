package com.medpath.lis.catalog.controller;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.catalog.model.dto.TestCatalogDto;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/test-catalog")
public class TestCatalogController {
    private final TestCatalogService catalog;

    public TestCatalogController(TestCatalogService catalog) {
        this.catalog = catalog;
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
