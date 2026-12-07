package com.medpath.lis.catalog.service;

import com.medpath.lis.catalog.domain.model.TestPackageDefinition;
import java.util.List;

public interface TestPackageService {
    List<TestPackageDefinition> findActive();
}
