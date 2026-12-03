package com.medpath.lis.order.service;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import java.util.List;
import java.util.Optional;

public interface OrderService {
    LabOrder create(OrderPlacement request, String key);
    LabOrder createDraft(OrderPlacement request, String key);
    LabOrder updateDraft(String id, OrderPlacement request, long version, String key);
    LabOrder changeStatus(String id, String status, long version, String key, String reason);
    boolean deleteDraft(String id, long version);
    Optional<LabOrder> findById(String id);
    List<LabOrder> findByVisitId(String visitId);
    List<LabOrder> findAllPlaced();
}
