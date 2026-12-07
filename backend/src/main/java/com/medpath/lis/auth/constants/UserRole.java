package com.medpath.lis.auth.constants;

import java.util.Arrays;

public enum UserRole {
    ADMINISTRATOR,
    RECEPTIONIST,
    LAB_TECHNICIAN,
    PATHOLOGIST,
    BILLING_OPERATOR;

    public static boolean isSupported(String role) {
        return role != null && Arrays.stream(values()).anyMatch(value -> value.name().equals(role));
    }
}
