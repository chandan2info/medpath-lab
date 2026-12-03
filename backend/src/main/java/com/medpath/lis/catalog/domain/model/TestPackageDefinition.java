package com.medpath.lis.catalog.domain.model;

import java.util.List;

public record TestPackageDefinition(String id, String name, List<String> testIds, boolean active) {
    public TestPackageDefinition { testIds = List.copyOf(testIds); }
}
