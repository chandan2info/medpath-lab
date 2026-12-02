package com.medpath.lis.specimen.model;

import jakarta.validation.constraints.NotBlank;

public record ChecklistItemRequest(@NotBlank String item, boolean completed) {}
