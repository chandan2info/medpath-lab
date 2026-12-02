package com.medpath.lis.billing.model.dto;

import jakarta.validation.constraints.NotBlank;

public record CreateInvoiceRequest(@NotBlank String orderId) {}
