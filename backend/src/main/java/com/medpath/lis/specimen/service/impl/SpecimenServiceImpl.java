package com.medpath.lis.specimen.service.impl;

import com.medpath.lis.specimen.model.dto.*;
import com.medpath.lis.specimen.repository.SpecimenRepository;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.service.SpecimenService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class SpecimenServiceImpl implements SpecimenService {
    private final SpecimenRepository repository;

    public SpecimenServiceImpl(SpecimenRepository repository) {
        this.repository = repository;
    }

    @Override public CollectionPlanDto collectionPlan(String orderId) { return repository.collectionPlan(orderId); }
    @Override public List<SpecimenDto> collect(CreateCollectionRequest request, String key) { return repository.collect(request, key).stream().map(this::toDto).toList(); }
    @Override public List<SpecimenDto> queue(String status, String priority, String query) { return repository.queue(status, priority, query).stream().map(this::toDto).toList(); }
    @Override public Optional<SpecimenDto> findById(String id) { return repository.findById(id).map(this::toDto); }
    @Override public SpecimenDto transition(String id, String action, long version, String key, String reason) { return toDto(repository.transition(id, action, version, key, reason)); }
    @Override public List<SpecimenEventDto> events(String id) { return repository.events(id).stream().map(this::toDto).toList(); }
    @Override public SpecimenLabelDto label(String id) { return repository.label(id); }
    @Override public Map<String, Object> reprintLabel(String id, int version, String reason, String key) { return repository.reprintLabel(id, version, reason, key); }
    
    private SpecimenDto toDto(Specimen specimen) {
        List<SpecimenGroupDto> groups = specimen.specimenGroups().stream()
                .map(group -> new SpecimenGroupDto(group.specimenType(), group.containerType(), group.testIds()))
                .toList();
        return new SpecimenDto(specimen.id(), specimen.accessionNumber(), specimen.barcode(), specimen.orderId(),
                specimen.patientId(), specimen.patientName(), specimen.testIds(), specimen.priority(), specimen.status(),
                specimen.collectedAt(), specimen.statusChangedAt(), specimen.collector(), specimen.fastingStatus(),
                specimen.collectionSite(), specimen.notes(), specimen.checklist(), groups, specimen.version());
    }

    private SpecimenEventDto toDto(SpecimenEvent event) {
        return new SpecimenEventDto(event.id(), event.type(), event.occurredAt(), event.actorId(), event.reason());
    }
}
