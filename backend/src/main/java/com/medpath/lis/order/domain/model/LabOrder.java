package com.medpath.lis.order.domain.model;

import java.util.List;

/** Domain entity representing a laboratory test order. */
public record LabOrder(
        String id,
        String orderCode,
        String visitId,
        String patientId,
        List<String> testIds,
        String priority,
        long subtotalPaise,
        long discountPaise,
        long totalPaise,
        String status,
        String createdAt,
        long version
) {
    public LabOrder {
        testIds = List.copyOf(testIds);
    }
}
