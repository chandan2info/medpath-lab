package com.medpath.lis.order.model.dto;

import java.util.List;

public record OrderDto(
        String id,String orderCode,String visitId,String patientId,List<String> testIds,
        String priority,long subtotalPaise,long discountPaise,long totalPaise,
        String status,String createdAt,long version
) {}
