package com.medpath.lis.specimen.model.dto;

import jakarta.validation.constraints.Min;

public record ReprintSpecimenLabelRequest(@Min(1) Integer labelVersion, String reason) {}
