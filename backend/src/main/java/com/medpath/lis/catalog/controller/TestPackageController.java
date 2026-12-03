package com.medpath.lis.catalog.controller;

import com.medpath.lis.catalog.domain.model.TestPackageDefinition;
import com.medpath.lis.catalog.model.dto.TestPackageDto;
import com.medpath.lis.catalog.service.TestPackageService;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/test-catalog/packages")
public class TestPackageController {
    private final TestPackageService packages;
    public TestPackageController(TestPackageService packages) { this.packages = packages; }

    @GetMapping
    @PreAuthorize("hasAuthority('TEST_CATALOG_READ')")
    public ApiEnvelope<PageResponse<TestPackageDto>> list() {
        return ApiEnvelope.of(new PageResponse<>(packages.findActive().stream().map(this::toDto).toList(), ""));
    }

    private TestPackageDto toDto(TestPackageDefinition item) {
        return new TestPackageDto(item.id(), item.name(), item.testIds());
    }
}
