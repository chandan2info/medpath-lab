package com.medpath.lis.catalog.domain.model;

/** Domain representation of a laboratory test in the local test master. */
public record TestDefinition(
        String id,
        String name,
        String category,
        long pricePaise,
        int tatHours,
        String tubeType,
        String sampleType,
        String preparation,
        boolean active
) {
}
