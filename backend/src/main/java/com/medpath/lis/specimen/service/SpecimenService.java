package com.medpath.lis.specimen.service;

import com.medpath.lis.specimen.domain.model.CollectionPlan;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenCollection;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.domain.model.SpecimenLabel;

import java.util.List;
import java.util.Optional;

/** Application service exposing specimen workflow use cases through domain contracts. */
public interface SpecimenService {
    CollectionPlan collectionPlan(String orderId);
    List<Specimen> collect(SpecimenCollection request, String idempotencyKey);
    List<Specimen> queue(String status, String priority, String query);
    Optional<Specimen> findById(String id);
    Specimen transition(String id, String action, long version, String idempotencyKey, String reason);
    List<SpecimenEvent> events(String id);
    SpecimenLabel label(String id);
    SpecimenLabel reprintLabel(String id, int version, String reason, String idempotencyKey);

    class SpecimenNotFoundException extends com.medpath.lis.common.exception.ResourceNotFoundException {
        public SpecimenNotFoundException() {
            super("The specimen does not exist.");
        }
    }
}
