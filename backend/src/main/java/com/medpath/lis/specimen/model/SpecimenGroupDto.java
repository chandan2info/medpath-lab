package com.medpath.lis.specimen.model;

import java.util.List;

public record SpecimenGroupDto(String specimenType,String containerType,List<String> testIds) {}
