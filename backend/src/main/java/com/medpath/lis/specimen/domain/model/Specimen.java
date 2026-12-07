package com.medpath.lis.specimen.domain.model;

import java.util.List;

/** Domain entity representing a collected specimen and its workflow state. */
public record Specimen(
        String id, String accessionNumber, String barcode, String orderId, String patientId, String patientName,
        List<String> testIds, String priority, String status, String collectedAt, String statusChangedAt,
        String collector, String fastingStatus, String collectionSite, String notes, List<String> checklist,
        List<SpecimenGroup> specimenGroups, long version, int labelVersion
) {
    public Specimen {
        testIds = List.copyOf(testIds);
        checklist = List.copyOf(checklist);
        specimenGroups = List.copyOf(specimenGroups);
    }
}
