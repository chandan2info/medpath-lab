package com.medpath.lis.patient.service.impl;

import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.model.dto.PatientDto;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.patient.service.PatientService;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.Optional;

@Service
public class PatientServiceImpl implements PatientService {
    private final PatientRepository repository;
    public PatientServiceImpl(PatientRepository repository) { this.repository = repository; }

    @Override
    public List<PatientDto> search(String query, int limit) {
        String q = query == null ? "" : query.trim().toLowerCase();
        return repository.findAll().stream().map(this::toDto)
                .filter(p -> q.isBlank() || p.patientCode().toLowerCase().contains(q)
                        || p.givenName().toLowerCase().contains(q) || p.familyName().toLowerCase().contains(q)
                        || p.mobile().contains(q))
                .limit(Math.max(1, Math.min(limit, 100))).toList();
    }

    @Override public Optional<PatientDto> findById(String id) { return repository.findById(id).map(this::toDto); }
    @Override public PatientDto create(CreatePatientRequest request, String key) { return toDto(repository.create(toRegistration(request), key)); }
    @Override public Optional<PatientDto> update(String id, CreatePatientRequest request, long version) {
        return repository.update(id, toRegistration(request), version).map(this::toDto);
    }

    private PatientRegistration toRegistration(CreatePatientRequest request) {
        return new PatientRegistration(request.givenName(), request.familyName(), request.dateOfBirth(),
                request.administrativeSex(), request.mobile(), request.email(), request.bloodGroup(), request.address());
    }

    private PatientDto toDto(Patient patient) {
        return new PatientDto(patient.id(), patient.patientCode(), patient.givenName(), patient.familyName(),
                patient.dateOfBirth(), patient.administrativeSex(), patient.mobile(), patient.email(),
                patient.bloodGroup(), patient.address(), patient.version());
    }
}
