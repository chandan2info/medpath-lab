package com.medpath.lis.order.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.List;

public record CreateOrderRequest(
        @NotBlank String visitId,
        @NotEmpty List<@NotBlank @Size(max=30) String> testIds,
        @NotBlank String priority,
        @PositiveOrZero long discountPaise
) {}
