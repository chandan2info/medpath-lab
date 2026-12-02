package com.medpath.lis.specimen.model.dto;

import jakarta.validation.constraints.NotBlank;

public record ChecklistItemRequest(@NotBlank String item, boolean completed) {}
