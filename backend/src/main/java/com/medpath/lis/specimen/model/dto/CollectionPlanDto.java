package com.medpath.lis.specimen.model.dto;

import java.util.List;

public record CollectionPlanDto(String orderId,List<CollectionRequirementDto> requirements) {}
