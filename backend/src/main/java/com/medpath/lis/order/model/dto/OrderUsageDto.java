package com.medpath.lis.order.model.dto;

import java.util.List;

public record OrderUsageDto(String testId, long orderCount, List<String> coOrderedTestIds) {
    public OrderUsageDto { coOrderedTestIds = List.copyOf(coOrderedTestIds); }
}
