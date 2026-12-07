package com.medpath.lis.result.model.dto;

import jakarta.validation.constraints.Size;

public record ReviewDecisionRequest(@Size(max = 2000) String note) {}
