package com.medpath.lis.catalog.repository;

import com.medpath.lis.catalog.domain.model.TestPackageDefinition;
import java.util.List;

public interface TestPackageRepository {
    List<TestPackageDefinition> findActive();
}
