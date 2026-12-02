package com.medpath.lis.order.repository;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import java.util.List;
import java.util.Optional;

/** Persistence port for laboratory orders. */
public interface OrderRepository {
    LabOrder create(CreateOrderRequest request);
    LabOrder create(CreateOrderRequest request, String idempotencyKey);
    List<LabOrder> findByVisitId(String visitId);
    Optional<LabOrder> findById(String id);
}
