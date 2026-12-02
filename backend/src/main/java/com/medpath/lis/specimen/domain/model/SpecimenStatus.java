package com.medpath.lis.specimen.domain.model;

public enum SpecimenStatus {
    COLLECTED("collected"),
    RECEIVED("received"),
    PROCESSING("processing"),
    RESULTS_ENTERED("results_entered"),
    REJECTED("rejected");

    private final String value;

    SpecimenStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
