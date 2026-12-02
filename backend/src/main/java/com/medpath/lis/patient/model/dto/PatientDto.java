package com.medpath.lis.patient.model.dto;

public record PatientDto(
        String id, String patientCode, String givenName, String familyName,
        String dateOfBirth, String administrativeSex, String mobile, String email, String bloodGroup, String address, long version
) {}
