package com.medpath.lis.specimen.service;

import com.medpath.lis.specimen.model.dto.CollectionPlanDto;
import com.medpath.lis.specimen.model.dto.CreateCollectionRequest;
import com.medpath.lis.specimen.model.dto.SpecimenDto;
import com.medpath.lis.specimen.model.dto.SpecimenEventDto;
import com.medpath.lis.specimen.model.dto.SpecimenLabelDto;

import java.util.List;
import java.util.Optional;

/** Application service exposing specimen workflow operations to the API layer. */
public interface SpecimenService {
    CollectionPlanDto collectionPlan(String orderId);
    List<SpecimenDto> collect(CreateCollectionRequest request, String idempotencyKey);
    List<SpecimenDto> queue(String status, String priority, String query);
    Optional<SpecimenDto> findById(String id);
    SpecimenDto transition(String id, String action, long version, String idempotencyKey, String reason);
    List<SpecimenEventDto> events(String id);
    SpecimenLabelDto label(String id);
    SpecimenLabelDto reprintLabel(String id, int version, String reason, String idempotencyKey);

    class SpecimenNotFoundException extends RuntimeException {
        public SpecimenNotFoundException() {
            super("The specimen does not exist.");
        }
    }
}
