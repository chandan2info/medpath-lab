package com.medpath.lis.order.repository;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import java.util.List;
import java.util.Optional;

/** Persistence port for laboratory orders. */
public interface OrderRepository {
    LabOrder create(OrderPlacement request);
    LabOrder create(OrderPlacement request, String idempotencyKey);
    List<LabOrder> findByVisitId(String visitId);
    Optional<LabOrder> findById(String id);
}
