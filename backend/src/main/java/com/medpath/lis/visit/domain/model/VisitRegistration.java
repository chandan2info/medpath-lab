package com.medpath.lis.visit.domain.model;

/** Domain command for registering a visit. */
public record VisitRegistration(String patientId, String visitType, String referringDoctor, String fastingStatus, String collectionMethod, String clinicalNotes, String medications, String collectionAddress, String collectionDate, String collectionTime, String collectionInstructions) {
}
