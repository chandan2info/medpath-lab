package com.medpath.lis.auth.constants;

/** Fine-grained capabilities enforced by backend endpoints and exposed to the UI. */
public enum Permission {
    PATIENT_READ,
    PATIENT_REGISTER,
    PATIENT_UPDATE,
    TEST_CATALOG_READ,
    TEST_CATALOG_MANAGE,
    ORDER_READ,
    ORDER_CREATE,
    ORDER_UPDATE,
    BILLING_READ,
    BILLING_CREATE,
    BILLING_REFUND,
    SAMPLE_READ,
    SAMPLE_COLLECT,
    SAMPLE_PROCESS,
    RESULT_READ,
    RESULT_ENTER,
    RESULT_VALIDATE,
    REPORT_READ,
    REPORT_GENERATE,
    REPORT_DISPATCH,
    STAFF_MANAGE,
    SETTINGS_MANAGE,
    ANALYTICS_READ,
    AUDIT_READ
}
