package com.medpath.lis.specimen.model.dto;

import java.util.List;

public record SpecimenGroupDto(String specimenType,String containerType,List<String> testIds) {}
