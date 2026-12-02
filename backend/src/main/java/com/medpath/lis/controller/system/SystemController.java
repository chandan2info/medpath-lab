package com.medpath.lis.controller.system;

import com.medpath.lis.constants.AppConstants;
import com.medpath.lis.settings.domain.model.OperatingModeSettings;
import com.medpath.lis.settings.service.OperatingModeService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system")
public class SystemController {
    private final OperatingModeService operatingModeService;

    public SystemController(OperatingModeService operatingModeService) {
        this.operatingModeService = operatingModeService;
    }

    @GetMapping("/info")
    public Map<String, String> info() {
        return Map.of(
                "application", AppConstants.APPLICATION_NAME,
                "service", AppConstants.BACKEND_SERVICE_NAME,
                "mode", AppConstants.APPLICATION_MODE,
                "status", "running"
        );
    }

    @GetMapping("/settings/operating-mode")
    public OperatingModeSettings operatingMode() {
        return operatingModeService.current();
    }

    @PutMapping("/settings/operating-mode")
    public OperatingModeSettings updateOperatingMode(
            @RequestBody OperatingModeUpdateRequest request,
            Authentication authentication) {
        return operatingModeService.setMultiStaffEnabled(
                request.multiStaffEnabled(),
                authentication == null ? "unknown" : authentication.getName());
    }

    public record OperatingModeUpdateRequest(boolean multiStaffEnabled) {
    }
}
