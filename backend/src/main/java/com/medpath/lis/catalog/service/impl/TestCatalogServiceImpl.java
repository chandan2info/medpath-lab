package com.medpath.lis.catalog.service.impl;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.catalog.model.dto.TestCatalogDto;
import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.catalog.service.TestCatalogService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class TestCatalogServiceImpl implements TestCatalogService {
    private final TestCatalogRepository repository;

    public TestCatalogServiceImpl(TestCatalogRepository repository) { this.repository = repository; }

    @Override
    public List<TestCatalogDto> findActive() {
        return repository.findActive().stream().map(this::toDto).toList();
    }

    private TestCatalogDto toDto(TestDefinition test) {
        return new TestCatalogDto(test.id(), test.name(), test.category(), test.pricePaise(), test.tatHours(),
                test.tubeType(), test.sampleType(), test.preparation(), test.active());
    }
}
