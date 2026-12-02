package com.medpath.lis.specimen.service;

import com.medpath.lis.specimen.model.dto.*;
import java.util.List;
import java.util.Optional;

public interface SpecimenService {
    CollectionPlanDto collectionPlan(String orderId);
    List<SpecimenDto> collect(CreateCollectionRequest request, String idempotencyKey);
    List<SpecimenDto> queue(String status, String priority, String query);
    Optional<SpecimenDto> findById(String id);
    SpecimenDto transition(String id, String action, long version, String idempotencyKey, String reason);
    List<SpecimenEventDto> events(String id);
    SpecimenLabelDto label(String id);
    java.util.Map<String, Object> reprintLabel(String id, int version, String reason, String idempotencyKey);
}
