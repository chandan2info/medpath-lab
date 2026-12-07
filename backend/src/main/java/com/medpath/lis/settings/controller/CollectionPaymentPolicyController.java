package com.medpath.lis.settings.controller;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import com.medpath.lis.settings.service.CollectionPaymentPolicyService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/settings/collection-payment-policy")
public class CollectionPaymentPolicyController {
    private final CollectionPaymentPolicyService policyService;

    public CollectionPaymentPolicyController(CollectionPaymentPolicyService policyService) {
        this.policyService = policyService;
    }

    @GetMapping
    @PreAuthorize("hasAnyAuthority('BILLING_READ', 'SAMPLE_COLLECT', 'SETTINGS_MANAGE')")
    public ApiEnvelope<CollectionPaymentPolicy> get() {
        return ApiEnvelope.of(policyService.current());
    }

    @PutMapping
    @PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
    @ResponseStatus(HttpStatus.OK)
    public ApiEnvelope<CollectionPaymentPolicy> update(@RequestBody CollectionPaymentPolicy request,
                                                         Authentication authentication) {
        MedPathUser actor = (MedPathUser) authentication.getPrincipal();
        CollectionPaymentPolicy updated = policyService.update(request);
        // Actor identity is retained in the application log for operational traceability.
        org.slf4j.LoggerFactory.getLogger(CollectionPaymentPolicyController.class)
                .info("Collection payment policy updated by administrator {}", actor.username());
        return ApiEnvelope.of(updated);
    }
}
