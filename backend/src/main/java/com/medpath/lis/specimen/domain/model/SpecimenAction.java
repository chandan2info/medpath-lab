package com.medpath.lis.specimen.domain.model;

import java.util.Arrays;

public enum SpecimenAction {
    COLLECTED("collected"),
    RECEIVE("receive"),
    START_PROCESSING("start-processing"),
    RESULTS_ENTERED("results-entered"),
    RETURN_FOR_CORRECTION("return-for-correction"),
    REPORT_GENERATED("report-generated"),
    DISPATCHED("dispatched"),
    REJECT("reject"),
    RECOLLECT("recollect"),
    LABEL_REPRINTED("label-reprinted");

    private final String value;

    SpecimenAction(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }

    public static SpecimenAction fromValue(String value) {
        return Arrays.stream(values())
                .filter(action -> action.value.equals(value))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unsupported specimen action: " + value));
    }
}
