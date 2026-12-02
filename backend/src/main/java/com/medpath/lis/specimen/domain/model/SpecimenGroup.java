package com.medpath.lis.specimen.domain.model;

import java.util.List;

/** Tube and specimen grouping for a laboratory collection. */
public record SpecimenGroup(String specimenType, String containerType, List<String> testIds) {
    public SpecimenGroup {
        testIds = List.copyOf(testIds);
    }
}
