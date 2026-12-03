package com.medpath.lis.order.repository;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import java.util.List;
import java.util.Optional;

public interface OrderRepository {
    LabOrder create(OrderPlacement request);
    LabOrder create(OrderPlacement request, String idempotencyKey);
    LabOrder createDraft(OrderPlacement request, String idempotencyKey);
    LabOrder updateDraft(String id, OrderPlacement request, long expectedVersion, String idempotencyKey);
    LabOrder changeStatus(String id, String status, long expectedVersion, String idempotencyKey, String reason);
    boolean deleteDraft(String id, long expectedVersion);
    List<LabOrder> findByVisitId(String visitId);
    List<LabOrder> findAllPlaced();
    Optional<LabOrder> findById(String id);
}
