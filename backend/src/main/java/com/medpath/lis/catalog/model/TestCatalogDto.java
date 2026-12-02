package com.medpath.lis.catalog.model;

public record TestCatalogDto(
        String id, String name, String category, long pricePaise, int tatHours,
        String tubeType, String sampleType, String preparation, boolean active
) {}
