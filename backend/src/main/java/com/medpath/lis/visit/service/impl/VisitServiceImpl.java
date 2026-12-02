package com.medpath.lis.visit.service.impl;

import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.model.dto.VisitDto;
import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.repository.VisitRepository;
import com.medpath.lis.visit.service.VisitService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class VisitServiceImpl implements VisitService {
    private final VisitRepository repository;

    public VisitServiceImpl(VisitRepository repository) { this.repository = repository; }

    @Override public VisitDto create(CreateVisitRequest request, String key) { return toDto(repository.create(new VisitRegistration(request.patientId(), request.visitType(), request.referringDoctor(),
                request.fastingStatus(), request.collectionMethod(), request.clinicalNotes(), request.medications(),
                request.collectionAddress(), request.collectionDate(), request.collectionTime(), request.collectionInstructions()), key)); }
    @Override public List<VisitDto> findByPatientId(String patientId) { return repository.findByPatientId(patientId).stream().map(this::toDto).toList(); }

    private VisitDto toDto(Visit visit) {
        return new VisitDto(visit.id(), visit.visitCode(), visit.patientId(), visit.visitType(), visit.referringDoctor(),
                visit.fastingStatus(), visit.collectionMethod(), visit.clinicalNotes(), visit.medications(),
                visit.collectionAddress(), visit.collectionDate(), visit.collectionTime(), visit.collectionInstructions(),
                visit.status(), visit.createdAt(), visit.version());
    }
}
