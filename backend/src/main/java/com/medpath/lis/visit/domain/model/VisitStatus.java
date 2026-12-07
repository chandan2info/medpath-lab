package com.medpath.lis.visit.domain.model;

public enum VisitStatus {
    REGISTERED("registered");

    private final String value;

    VisitStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
