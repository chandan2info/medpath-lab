package com.medpath.lis.catalog.service.impl;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.catalog.service.TestCatalogService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class TestCatalogServiceImpl implements TestCatalogService {
    private final TestCatalogRepository repository;

    public TestCatalogServiceImpl(TestCatalogRepository repository) {
        this.repository = repository;
    }

    @Override
    public List<TestDefinition> findActive() {
        return repository.findActive();
    }
}
