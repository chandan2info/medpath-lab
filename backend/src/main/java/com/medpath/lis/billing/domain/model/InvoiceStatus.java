package com.medpath.lis.billing.domain.model;

public enum InvoiceStatus {
    UNPAID("unpaid"),
    PAID("paid"),
    PARTIAL("partial");

    private final String value;

    InvoiceStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
