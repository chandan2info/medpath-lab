package com.medpath.lis.system.controller;

import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.system.service.AdminAuditService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;

import java.util.List;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/admin")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class AdminActivityController {
    private final AdminAuditService auditService;

    public AdminActivityController(AdminAuditService auditService) {
        this.auditService = auditService;
    }


    @GetMapping(path = "/activity/stream", produces = "text/event-stream")
    public SseEmitter activityStream() {
        SseEmitter emitter = new SseEmitter(0L);
        AutoCloseable subscription = auditService.subscribe(entry -> {
            try {
                emitter.send(SseEmitter.event().name("activity").id(entry.timestamp()).data(entry));
            } catch (IOException | IllegalStateException error) {
                emitter.complete();
            }
        });
        Runnable cleanup = () -> {
            try { subscription.close(); } catch (Exception ignored) { }
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> { cleanup.run(); emitter.complete(); });
        emitter.onError(error -> cleanup.run());
        return emitter;
    }

    @GetMapping("/activity")
    public ApiEnvelope<List<AdminAuditService.AdminActivityEntry>> activities() {
        return ApiEnvelope.of(auditService.findRecent().stream().limit(10).toList());
    }

    @GetMapping("/activity/page")
    public ApiEnvelope<AdminAuditService.AdminActivityPage> activityPage(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String module,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to) {
        return ApiEnvelope.of(auditService.findPage(page, size, search, module, status, from, to));
    }
}
