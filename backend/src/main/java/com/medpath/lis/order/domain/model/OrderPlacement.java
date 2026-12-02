package com.medpath.lis.order.domain.model;

import java.util.List;

/** Domain command for placing a laboratory order. */
public record OrderPlacement(String visitId, List<String> testIds, String priority, long discountPaise) {
    public OrderPlacement { testIds = List.copyOf(testIds); }
}
