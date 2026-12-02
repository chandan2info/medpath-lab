package com.medpath.lis.catalog.repository;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import java.util.List;
import java.util.Optional;

/** Persistence port for laboratory test definitions. */
public interface TestCatalogRepository {
    List<TestDefinition> findActive();
    Optional<TestDefinition> findById(String id);
}
