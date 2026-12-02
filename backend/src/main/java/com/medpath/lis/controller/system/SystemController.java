package com.medpath.lis.controller.system;

import com.medpath.lis.constants.AppConstants;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system")
public class SystemController {
    @GetMapping("/info")
    public Map<String, String> info() {
        return Map.of(
                "application", AppConstants.APPLICATION_NAME,
                "service", AppConstants.BACKEND_SERVICE_NAME,
                "mode", AppConstants.APPLICATION_MODE,
                "status", "running"
        );
    }
}
