package com.medpath.lis.specimen.model;

import java.util.Map;

public record SpecimenLabelDto(String barcode,int labelVersion,Map<String,String> fields) {}
