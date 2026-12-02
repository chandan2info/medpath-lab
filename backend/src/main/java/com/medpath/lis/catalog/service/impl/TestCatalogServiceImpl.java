package com.medpath.lis.catalog.service.impl;

import com.medpath.lis.catalog.model.dto.TestCatalogDto;
import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.catalog.service.TestCatalogService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class TestCatalogServiceImpl implements TestCatalogService {
    private final TestCatalogRepository repository;

    public TestCatalogServiceImpl(TestCatalogRepository repository) { this.repository = repository; }

    @Override public List<TestCatalogDto> findActive() { return repository.findActive(); }
}
