package com.medpath.lis.system.controller;

import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.system.model.dto.StorageHealthDto;
import com.medpath.lis.system.service.StorageHealthService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/storage")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class StorageHealthController {
    private final StorageHealthService storageHealthService;

    public StorageHealthController(StorageHealthService storageHealthService) {
        this.storageHealthService = storageHealthService;
    }

    @GetMapping("/health")
    public StorageHealthDto health() {
        return storageHealthService.getHealth();
    }
}
