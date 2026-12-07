package com.medpath.lis.order.domain.model;

import java.util.Arrays;

public enum OrderPriority {
    ROUTINE("routine"),
    URGENT("urgent"),
    STAT("stat");

    private final String value;

    OrderPriority(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }

    public static boolean isSupported(String value) {
        return Arrays.stream(values()).anyMatch(priority -> priority.value.equals(value));
    }
}
