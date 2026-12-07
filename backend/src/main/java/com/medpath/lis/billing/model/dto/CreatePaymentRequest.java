package com.medpath.lis.billing.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record CreatePaymentRequest(
        @Positive long amountPaise,
        @NotBlank String method,
        @Size(max=120) String providerReference
) {}
