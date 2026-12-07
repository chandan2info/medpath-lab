package com.medpath.lis.specimen.model.dto;

import java.util.List;

/** Specimen API projection with stable internal keys and readable linked business identifiers. */
public record SpecimenDto(
        String id, String accessionNumber, String barcode, String orderId, String patientId, String patientCode,
        String patientName, List<String> testIds, String priority, String status, String collectedAt,
        String statusChangedAt, String collector, String fastingStatus, String collectionSite, String notes,
        List<String> checklist, List<SpecimenGroupDto> specimenGroups, long version, String orderCode
) {
    public SpecimenDto(String id, String accessionNumber, String barcode, String orderId, String patientId,
                       String patientCode, String patientName, List<String> testIds, String priority, String status,
                       String collectedAt, String statusChangedAt, String collector, String fastingStatus,
                       String collectionSite, String notes, List<String> checklist,
                       List<SpecimenGroupDto> specimenGroups, long version) {
        this(id, accessionNumber, barcode, orderId, patientId, patientCode, patientName, testIds, priority, status,
                collectedAt, statusChangedAt, collector, fastingStatus, collectionSite, notes, checklist,
                specimenGroups, version, "");
    }
}
