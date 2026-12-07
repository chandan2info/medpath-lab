package com.medpath.lis.catalog.service;

import com.medpath.lis.catalog.domain.model.TestDefinition;

import java.util.List;

public interface TestCatalogService {
    List<TestDefinition> findActive();
}
