package com.medpath.lis.result.domain.model;

/** One analyte result as entered by the laboratory operator. */
public record ResultValue(
        String id, String analyteId, String valueKind, Double valueNumeric, String valueText,
        Boolean valueBoolean, String valueCode, String unit, String referenceText, String classification
) {}
