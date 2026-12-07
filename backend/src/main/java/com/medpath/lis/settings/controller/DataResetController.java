package com.medpath.lis.settings.controller;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.settings.service.DataResetService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/settings/data-reset")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class DataResetController {
    private final DataResetService resetService;

    public DataResetController(DataResetService resetService) {
        this.resetService = resetService;
    }

    @GetMapping
    public ApiEnvelope<StatusResponse> status() {
        return ApiEnvelope.of(new StatusResponse(resetService.isEnabled(),
                "Clears patient, visit, order, billing, sample, result and report test data. Test Master, settings and user accounts are preserved."));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.OK)
    public ApiEnvelope<DataResetService.ResetResult> reset(
            @Valid @RequestBody ResetRequest request, Authentication authentication) {
        MedPathUser user = (MedPathUser) authentication.getPrincipal();
        return ApiEnvelope.of(resetService.reset(request.confirmation(), user.username()));
    }

    public record ResetRequest(@NotBlank String confirmation) {}
    public record StatusResponse(boolean enabled, String description) {}
}
