package com.medpath.lis.auth.controller;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.model.dto.CreateStaffRequest;
import com.medpath.lis.auth.model.dto.ResetStaffPasswordRequest;
import com.medpath.lis.auth.model.dto.StaffResponse;
import com.medpath.lis.auth.model.dto.UpdateStaffRoleRequest;
import com.medpath.lis.auth.model.dto.UpdateStaffStatusRequest;
import com.medpath.lis.auth.service.StaffService;
import jakarta.validation.Valid;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@ConditionalOnProperty(prefix = "medpath.features.multi-staff", name = "enabled", havingValue = "true")
@RequestMapping("/api/v1/staff")
public class StaffController {
    private final StaffService staffService;

    public StaffController(StaffService staffService) {
        this.staffService = staffService;
    }

    @GetMapping
    public List<StaffResponse> findAll() {
        return staffService.findAll().stream().map(StaffResponse::from).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StaffResponse create(@Valid @RequestBody CreateStaffRequest request) {
        return StaffResponse.from(staffService.create(
                request.username(), request.displayName(), request.password(), request.role()));
    }

    @PatchMapping("/{userId}/role")
    public StaffResponse updateRole(@PathVariable UUID userId,
                                    @Valid @RequestBody UpdateStaffRoleRequest request,
                                    Authentication authentication) {
        return StaffResponse.from(staffService.updateRole(userId, request.role(), currentUser(authentication)));
    }

    @PatchMapping("/{userId}/status")
    public StaffResponse updateStatus(@PathVariable UUID userId,
                                      @RequestBody UpdateStaffStatusRequest request,
                                      Authentication authentication) {
        return StaffResponse.from(staffService.updateStatus(userId, request.enabled(), currentUser(authentication)));
    }

    @PutMapping("/{userId}/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetPassword(@PathVariable UUID userId,
                              @Valid @RequestBody ResetStaffPasswordRequest request,
                              Authentication authentication) {
        staffService.resetPassword(userId, request.password(), currentUser(authentication));
    }

    private MedPathUser currentUser(Authentication authentication) {
        return (MedPathUser) authentication.getPrincipal();
    }
}
