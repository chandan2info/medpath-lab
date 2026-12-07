package com.medpath.lis.patient.domain.model;

/** Domain command for registering a patient. */
public record PatientRegistration(String givenName, String familyName, String dateOfBirth, String administrativeSex, String mobile, String email, String bloodGroup, String address) {
}
