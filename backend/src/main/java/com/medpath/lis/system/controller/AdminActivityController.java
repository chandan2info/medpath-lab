package com.medpath.lis.system.controller;

import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.system.service.AdminAuditService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/admin")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class AdminActivityController {
    private final AdminAuditService auditService;

    public AdminActivityController(AdminAuditService auditService) {
        this.auditService = auditService;
    }

    @GetMapping("/activity")
    public ApiEnvelope<List<AdminAuditService.AdminActivityEntry>> activities() {
        return ApiEnvelope.of(auditService.findRecent());
    }
}
