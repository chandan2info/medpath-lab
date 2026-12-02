package com.medpath.lis.specimen.repository;

import com.medpath.lis.specimen.domain.model.CollectionPlan;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenCollection;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.domain.model.SpecimenLabel;

import java.util.List;
import java.util.Optional;

/** Persistence port for specimen workflow entities and actions. */
public interface SpecimenRepository {
    CollectionPlan collectionPlan(String orderId);
    List<Specimen> collect(SpecimenCollection request, String idempotencyKey);
    List<Specimen> queue(String status, String priority, String query);
    Optional<Specimen> findById(String sampleId);
    Specimen transition(String sampleId, String action, long expectedVersion, String idempotencyKey, String reason);
    List<SpecimenEvent> events(String sampleId);
    SpecimenLabel label(String sampleId);
    SpecimenLabel reprintLabel(String sampleId, int labelVersion, String reason, String idempotencyKey);
}
