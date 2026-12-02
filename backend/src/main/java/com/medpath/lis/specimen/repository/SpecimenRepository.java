package com.medpath.lis.specimen.repository;

import com.medpath.lis.specimen.model.dto.*;
import java.util.List;
import java.util.Map;
import java.util.Optional;

public interface SpecimenRepository {
    CollectionPlanDto collectionPlan(String orderId);
    List<SpecimenDto> collect(CreateCollectionRequest request, String idempotencyKey);
    List<SpecimenDto> queue(String status, String priority, String query);
    Optional<SpecimenDto> findById(String sampleId);
    SpecimenDto transition(String sampleId, String action, long expectedVersion, String idempotencyKey, String reason);
    List<SpecimenEventDto> events(String sampleId);
    SpecimenLabelDto label(String sampleId);
    Map<String, Object> reprintLabel(String sampleId, int labelVersion, String reason, String idempotencyKey);
}
