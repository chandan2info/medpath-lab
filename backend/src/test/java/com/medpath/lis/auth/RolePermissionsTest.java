package com.medpath.lis.auth;

import com.medpath.lis.auth.constants.Permission;
import com.medpath.lis.auth.security.RolePermissions;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RolePermissionsTest {
    @Test
    void administratorReceivesEveryPermission() {
        assertThat(RolePermissions.forRole("ADMINISTRATOR"))
                .containsExactlyInAnyOrder(Permission.values());
    }

    @Test
    void receptionistCanRegisterPatientsAndCreateBillsButCannotValidateResults() {
        var permissions = RolePermissions.forRole("RECEPTIONIST");

        assertThat(permissions).contains(
                Permission.PATIENT_REGISTER, Permission.ORDER_CREATE, Permission.BILLING_CREATE, Permission.ANALYTICS_READ);
        assertThat(permissions).doesNotContain(
                Permission.RESULT_VALIDATE, Permission.REPORT_DISPATCH, Permission.STAFF_MANAGE);
    }

    @Test
    void laboratoryTechnicianCanEnterButCannotValidateResults() {
        var permissions = RolePermissions.forRole("LAB_TECHNICIAN");

        assertThat(permissions).contains(Permission.SAMPLE_COLLECT, Permission.SAMPLE_PROCESS,
                Permission.RESULT_ENTER);
        assertThat(permissions).doesNotContain(Permission.RESULT_VALIDATE,
                Permission.REPORT_DISPATCH, Permission.BILLING_REFUND);
    }

    @Test
    void pathologistCanValidateAndDispatchReportsButCannotManageStaff() {
        var permissions = RolePermissions.forRole("PATHOLOGIST");

        assertThat(permissions).contains(Permission.RESULT_VALIDATE,
                Permission.REPORT_GENERATE, Permission.REPORT_DISPATCH);
        assertThat(permissions).doesNotContain(Permission.STAFF_MANAGE,
                Permission.BILLING_REFUND, Permission.SETTINGS_MANAGE, Permission.ANALYTICS_READ);
    }

    @Test
    void billingOperatorCannotEnterOrValidateResults() {
        var permissions = RolePermissions.forRole("BILLING_OPERATOR");

        assertThat(permissions).contains(Permission.BILLING_READ, Permission.BILLING_CREATE, Permission.ANALYTICS_READ);
        assertThat(permissions).doesNotContain(Permission.RESULT_ENTER,
                Permission.RESULT_VALIDATE, Permission.REPORT_DISPATCH);
    }

    @Test
    void unknownRoleReceivesNoPermissions() {
        assertThat(RolePermissions.forRole("UNKNOWN")).isEmpty();
        assertThat(RolePermissions.forRole(null)).isEmpty();
    }
}
