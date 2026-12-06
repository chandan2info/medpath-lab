package com.medpath.lis.specimen.domain.model;

public enum SpecimenStatus {
    COLLECTED("collected"),
    RECEIVED("received"),
    PROCESSING("processing"),
    RESULTS_ENTERED("results_entered"),
    CORRECTION_REQUIRED("correction_required"),
    REPORT_GENERATED("report_generated"),
    DISPATCHED("dispatched"),
    REJECTED("rejected");

    private final String value;

    SpecimenStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
