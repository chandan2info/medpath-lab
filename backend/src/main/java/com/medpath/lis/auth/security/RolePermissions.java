package com.medpath.lis.auth.security;

import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.auth.constants.Permission;
import com.medpath.lis.auth.constants.UserRole;

import java.util.Collections;
import java.util.EnumSet;
import java.util.Set;

/** Central source of truth for the initial LIS role-permission matrix. */
public final class RolePermissions {
    private static final Set<Permission> ADMINISTRATOR = Collections.unmodifiableSet(EnumSet.allOf(Permission.class));
    private static final Set<Permission> RECEPTIONIST = Set.of(
            Permission.PATIENT_READ, Permission.PATIENT_REGISTER, Permission.PATIENT_UPDATE,
            Permission.TEST_CATALOG_READ, Permission.ORDER_READ, Permission.ORDER_CREATE,
            Permission.ORDER_UPDATE, Permission.BILLING_READ, Permission.BILLING_CREATE, Permission.ANALYTICS_READ,
            Permission.SAMPLE_READ, Permission.REPORT_READ
    );
    private static final Set<Permission> LAB_TECHNICIAN = Set.of(
            Permission.PATIENT_READ, Permission.TEST_CATALOG_READ, Permission.ORDER_READ,
            Permission.SAMPLE_READ, Permission.SAMPLE_COLLECT, Permission.SAMPLE_PROCESS,
            Permission.RESULT_READ, Permission.RESULT_ENTER, Permission.REPORT_READ
    );
    private static final Set<Permission> PATHOLOGIST = Set.of(
            Permission.PATIENT_READ, Permission.TEST_CATALOG_READ, Permission.ORDER_READ,
            Permission.SAMPLE_READ, Permission.RESULT_READ, Permission.RESULT_VALIDATE,
            Permission.REPORT_READ, Permission.REPORT_GENERATE, Permission.REPORT_DISPATCH, Permission.ANALYTICS_READ
    );
    private static final Set<Permission> BILLING_OPERATOR = Set.of(
            Permission.PATIENT_READ, Permission.ORDER_READ, Permission.BILLING_READ,
            Permission.BILLING_CREATE, Permission.ANALYTICS_READ
    );

    private RolePermissions() {}

    public static Set<Permission> forRole(String role) {
        if (AuthConstants.ADMINISTRATOR_ROLE.equals(role)) return ADMINISTRATOR;
        if (!UserRole.isSupported(role)) return Set.of();
        return switch (UserRole.valueOf(role)) {
            case ADMINISTRATOR -> ADMINISTRATOR;
            case RECEPTIONIST -> RECEPTIONIST;
            case LAB_TECHNICIAN -> LAB_TECHNICIAN;
            case PATHOLOGIST -> PATHOLOGIST;
            case BILLING_OPERATOR -> BILLING_OPERATOR;
        };
    }
}
