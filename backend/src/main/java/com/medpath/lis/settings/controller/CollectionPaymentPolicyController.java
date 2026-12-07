package com.medpath.lis.settings.controller;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.settings.model.dto.CollectionPaymentPolicyDto;
import com.medpath.lis.settings.service.CollectionPaymentPolicyService;
import com.medpath.lis.system.service.AdminAuditService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/settings/collection-payment-policy")
public class CollectionPaymentPolicyController {
    private static final Logger LOGGER = LoggerFactory.getLogger(CollectionPaymentPolicyController.class);
    private static final String AUDIT_ACTION = "COLLECTION_PAYMENT_POLICY_UPDATE";
    private static final String AUDIT_MODULE = "BILLING_SETTINGS";

    private final CollectionPaymentPolicyService policyService;
    private final AdminAuditService adminAuditService;

    public CollectionPaymentPolicyController(CollectionPaymentPolicyService policyService,
                                             AdminAuditService adminAuditService) {
        this.policyService = policyService;
        this.adminAuditService = adminAuditService;
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('BILLING_READ', 'BILLING_CREATE', 'SAMPLE_COLLECT', 'SETTINGS_MANAGE')")
    public ApiEnvelope<CollectionPaymentPolicyDto> get() {
        return ApiEnvelope.of(CollectionPaymentPolicyDto.from(policyService.current()));
    }

    @PutMapping
    @PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
    @ResponseStatus(HttpStatus.OK)
    public ApiEnvelope<CollectionPaymentPolicyDto> update(@RequestBody CollectionPaymentPolicyDto request,
                                                         Authentication authentication) {
        MedPathUser actor = (MedPathUser) authentication.getPrincipal();
        String username = actor.username();
        CollectionPaymentPolicyDto previous = CollectionPaymentPolicyDto.from(policyService.current());
        CollectionPaymentPolicyDto requested = request;

        // Persist intent first: if audit storage is unavailable, do not change the policy.
        adminAuditService.record(username, AUDIT_ACTION + "_REQUESTED", AUDIT_MODULE,
                "Requested policy: " + requested, "SUCCESS");

        final CollectionPaymentPolicyDto updated;
        try {
            updated = CollectionPaymentPolicyDto.from(policyService.update(request.toDomain()));
        } catch (RuntimeException error) {
            try {
                adminAuditService.record(username, AUDIT_ACTION, AUDIT_MODULE,
                        "Policy update failed. Previous policy: " + previous
                                + "; requested policy: " + requested
                                + "; reason: " + safeMessage(error), "FAILED");
            } catch (RuntimeException auditError) {
                error.addSuppressed(auditError);
                LOGGER.error("Failed to persist failure audit for collection payment policy update by {}",
                        username, auditError);
            }
            throw error;
        }

        // The requested event remains durable even if the completion event cannot be written.
        try {
            adminAuditService.record(username, AUDIT_ACTION, AUDIT_MODULE,
                    "Policy updated. Previous policy: " + previous + "; new policy: " + updated, "SUCCESS");
        } catch (RuntimeException auditError) {
            LOGGER.error("Policy was updated by {}, but its completion audit event could not be persisted",
                    username, auditError);
        }
        return ApiEnvelope.of(updated);
    }

    private String safeMessage(RuntimeException error) {
        String message = error.getMessage();
        return message == null || message.isBlank() ? error.getClass().getSimpleName() : message;
    }
}
