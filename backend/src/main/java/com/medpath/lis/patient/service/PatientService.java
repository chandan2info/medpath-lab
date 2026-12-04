package com.medpath.lis.patient.service;

import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.domain.model.PatientRegistration;

import java.util.List;
import java.util.Optional;

public interface PatientService {
    List<Patient> search(String query, int limit);
    Optional<Patient> findById(String id);
    List<Patient> findDuplicateCandidates(String givenName, String familyName, String dateOfBirth,
                                          String administrativeSex, String excludePatientId);
    Patient create(PatientRegistration request, String key);
    Optional<Patient> update(String id, PatientRegistration request, long version);
}
