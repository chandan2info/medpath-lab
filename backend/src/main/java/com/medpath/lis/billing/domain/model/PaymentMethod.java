package com.medpath.lis.billing.domain.model;

import java.util.Arrays;

public enum PaymentMethod {
    CASH("cash"),
    UPI("upi"),
    CARD("card"),
    BANK_TRANSFER("bank_transfer"),
    CREDIT("credit"),
    GATEWAY("gateway");

    private final String value;

    PaymentMethod(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }

    public static boolean isSupported(String value) {
        return Arrays.stream(values()).anyMatch(method -> method.value.equals(value));
    }
}
