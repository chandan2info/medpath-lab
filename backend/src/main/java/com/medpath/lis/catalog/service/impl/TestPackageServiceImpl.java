package com.medpath.lis.catalog.service.impl;

import com.medpath.lis.catalog.domain.model.TestPackageDefinition;
import com.medpath.lis.catalog.repository.TestPackageRepository;
import com.medpath.lis.catalog.service.TestPackageService;
import org.springframework.stereotype.Service;
import java.util.List;

@Service
public class TestPackageServiceImpl implements TestPackageService {
    private final TestPackageRepository repository;
    public TestPackageServiceImpl(TestPackageRepository repository) { this.repository = repository; }
    @Override public List<TestPackageDefinition> findActive() { return repository.findActive(); }
}
