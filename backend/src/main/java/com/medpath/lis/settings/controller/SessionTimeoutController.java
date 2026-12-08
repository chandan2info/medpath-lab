package com.medpath.lis.settings.controller;

import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.settings.domain.model.OperatingModeSettings;
import com.medpath.lis.settings.service.OperatingModeService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/settings/session-timeout")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class SessionTimeoutController {
    private final OperatingModeService settings;

    public SessionTimeoutController(OperatingModeService settings) {
        this.settings = settings;
    }

    @GetMapping
    public SessionTimeoutResponse get(Authentication authentication) {
        requireAdministrator(authentication);
        return response(settings.current());
    }

    @PutMapping
    @ResponseStatus(HttpStatus.OK)
    public SessionTimeoutResponse update(@Valid @RequestBody SessionTimeoutRequest request,
                                         Authentication authentication) {
        MedPathUser actor = requireAdministrator(authentication);
        return response(settings.setIdleTimeoutMinutes(request.idleTimeoutMinutes(), actor.username()));
    }

    private MedPathUser requireAdministrator(Authentication authentication) {
        MedPathUser actor = (MedPathUser) authentication.getPrincipal();
        if (!AuthConstants.ADMINISTRATOR_ROLE.equals(actor.role())) {
            throw new AccessDeniedException("Only administrators can change the session timeout.");
        }
        return actor;
    }

    private SessionTimeoutResponse response(OperatingModeSettings value) {
        return new SessionTimeoutResponse(value.idleTimeoutMinutes(),
                OperatingModeSettings.MIN_IDLE_TIMEOUT_MINUTES,
                OperatingModeSettings.MAX_IDLE_TIMEOUT_MINUTES);
    }

    public record SessionTimeoutRequest(@NotNull @Min(5) @Max(30) Integer idleTimeoutMinutes) {}
    public record SessionTimeoutResponse(int idleTimeoutMinutes, int minimumMinutes, int maximumMinutes) {}
}
