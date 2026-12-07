package com.medpath.lis.specimen.domain.model;
import java.util.Map;
public record SpecimenLabel(String barcode, int labelVersion, Map<String, String> fields) {
    public SpecimenLabel { fields = Map.copyOf(fields); }
}
