package com.medpath.lis.visit.model.dto;

public record VisitDto(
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
) {}
