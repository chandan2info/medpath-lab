package com.medpath.lis.visit.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateVisitRequest(
        @NotBlank String patientId,
        @NotBlank @Size(max = 40) String visitType,
        @Size(max = 120) String referringDoctor,
        @Size(max = 30) String fastingStatus,
        @NotBlank @Size(max = 40) String collectionMethod,
        @Size(max = 2000) String clinicalNotes,
        @Size(max = 2000) String medications,
        @Size(max = 500) String collectionAddress,
        @Size(max = 20) String collectionDate,
        @Size(max = 20) String collectionTime,
        @Size(max = 1000) String collectionInstructions
) {}
