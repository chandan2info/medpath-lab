package com.medpath.lis.visit.domain.model;

/** Domain entity representing a patient visit. */
public record Visit(
        String id,
        String visitCode,
        String patientId,
        String visitType,
        String referringDoctor,
        String fastingStatus,
        String collectionMethod,
        String clinicalNotes,
        String medications,
        String collectionAddress,
        String collectionDate,
        String collectionTime,
        String collectionInstructions,
        String status,
        String createdAt,
        long version
) {
}
