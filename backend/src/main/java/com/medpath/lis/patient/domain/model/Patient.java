package com.medpath.lis.patient.domain.model;

/** Domain entity representing a registered patient. */
public record Patient(
        String id,
        String patientCode,
        String givenName,
        String familyName,
        String dateOfBirth,
        String administrativeSex,
        String mobile,
        String email,
        String bloodGroup,
        String address,
        long version
) {
}
