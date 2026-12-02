package com.medpath.lis.order.service;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;

import java.util.List;

public interface OrderService {
    LabOrder create(OrderPlacement request, String key);
    List<LabOrder> findByVisitId(String visitId);
}
