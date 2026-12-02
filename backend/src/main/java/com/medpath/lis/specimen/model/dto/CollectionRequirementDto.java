package com.medpath.lis.specimen.model.dto;

import java.util.List;

public record CollectionRequirementDto(String orderItemId,String specimenType,String containerType,List<String> checklist) {}
