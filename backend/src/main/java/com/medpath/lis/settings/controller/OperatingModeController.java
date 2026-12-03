package com.medpath.lis.settings.controller;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.settings.model.dto.OperatingModeRequest;
import com.medpath.lis.settings.model.dto.OperatingModeResponse;
import com.medpath.lis.settings.service.OperatingModeService;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@ConditionalOnProperty(prefix = "medpath.features.multi-staff", name = "enabled", havingValue = "true")
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/settings/operating-mode")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class OperatingModeController {
    private final OperatingModeService operatingModeService;

    public OperatingModeController(OperatingModeService operatingModeService) {
        this.operatingModeService = operatingModeService;
    }

    @GetMapping
    public OperatingModeResponse get() {
        return OperatingModeResponse.from(operatingModeService.current());
    }

    @PutMapping
    @ResponseStatus(HttpStatus.OK)
    public OperatingModeResponse update(@Valid @RequestBody OperatingModeRequest request,
                                        Authentication authentication) {
        MedPathUser actor = (MedPathUser) authentication.getPrincipal();
        return OperatingModeResponse.from(operatingModeService.setMultiStaffEnabled(
                request.multiStaffEnabled(), actor.username()));
    }
}
