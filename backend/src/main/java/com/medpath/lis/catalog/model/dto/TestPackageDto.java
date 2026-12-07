package com.medpath.lis.catalog.model.dto;

import java.util.List;

public record TestPackageDto(String id, String name, List<String> testIds) {}
