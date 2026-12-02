package com.medpath.lis.specimen.repository;

import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.model.dto.*;
import java.util.List;
import java.util.Map;
import java.util.Optional;

public interface SpecimenRepository {
    CollectionPlanDto collectionPlan(String orderId);
    List<Specimen> collect(CreateCollectionRequest request, String idempotencyKey);
    List<Specimen> queue(String status, String priority, String query);
    Optional<Specimen> findById(String sampleId);
    Specimen transition(String sampleId, String action, long expectedVersion, String idempotencyKey, String reason);
    List<SpecimenEvent> events(String sampleId);
    SpecimenLabelDto label(String sampleId);
    Map<String, Object> reprintLabel(String sampleId, int labelVersion, String reason, String idempotencyKey);
}
