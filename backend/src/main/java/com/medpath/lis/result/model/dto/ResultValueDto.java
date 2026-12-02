package com.medpath.lis.result.model.dto;

import com.medpath.lis.result.domain.model.ResultValue;

public record ResultValueDto(
        String id, String analyteId, String valueKind, Double valueNumeric, String valueText,
        Boolean valueBoolean, String valueCode, String unit, String referenceText, String classification
) {
    public ResultValue toDomain() {
        return new ResultValue(id, analyteId, valueKind, valueNumeric, valueText, valueBoolean, valueCode, unit, referenceText, classification);
    }
    public static ResultValueDto from(ResultValue value) {
        return new ResultValueDto(value.id(), value.analyteId(), value.valueKind(), value.valueNumeric(),
                value.valueText(), value.valueBoolean(), value.valueCode(), value.unit(), value.referenceText(), value.classification());
    }
}
