package com.medpath.lis.order.model.dto;

import java.util.List;

public record OrderReviewDto(OrderDto order, List<ReviewAlertDto> alerts) {
    public record ReviewAlertDto(String code, String severity, String message, boolean blocking) {}
}
