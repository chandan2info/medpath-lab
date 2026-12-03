package com.medpath.lis.system.controller;

import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.system.model.dto.SystemInfoDto;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system")
public class SystemController {
    @GetMapping("/info")
    public SystemInfoDto info() {
        return new SystemInfoDto(
                AppConstants.APPLICATION_NAME,
                AppConstants.BACKEND_SERVICE_NAME,
                AppConstants.APPLICATION_MODE,
                "running"
        );
    }
}
