package com.medpath.lis.patient.service.impl;

import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.patient.service.PatientService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Service
public class PatientServiceImpl implements PatientService {
    private final PatientRepository repository;

    public PatientServiceImpl(PatientRepository repository) {
        this.repository = repository;
    }

    @Override
    public List<Patient> search(String query, int limit) {
        String normalizedQuery = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        return repository.findAll().stream()
                .filter(patient -> normalizedQuery.isBlank()
                        || patient.patientCode().toLowerCase(Locale.ROOT).contains(normalizedQuery)
                        || patient.givenName().toLowerCase(Locale.ROOT).contains(normalizedQuery)
                        || patient.familyName().toLowerCase(Locale.ROOT).contains(normalizedQuery)
                        || patient.mobile().contains(normalizedQuery))
                .limit(Math.max(1, Math.min(limit, 100)))
                .toList();
    }

    @Override
    public Optional<Patient> findById(String id) {
        return repository.findById(id);
    }

    @Override
    public Patient create(PatientRegistration request, String key) {
        return repository.create(request, key);
    }

    @Override
    public Optional<Patient> update(String id, PatientRegistration request, long version) {
        return repository.update(id, request, version);
    }
}
