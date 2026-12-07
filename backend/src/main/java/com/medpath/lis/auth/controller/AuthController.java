package com.medpath.lis.auth.controller;

import com.medpath.lis.common.constants.AppConstants;

import com.medpath.lis.auth.model.dto.AuthResponse;
import com.medpath.lis.auth.model.dto.LoginRequest;
import com.medpath.lis.auth.model.dto.SetupRequest;
import com.medpath.lis.auth.model.dto.SetupStatusResponse;
import com.medpath.lis.auth.model.dto.UserProfileResponse;
import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping("/setup-status")
    public SetupStatusResponse setupStatus() {
        return new SetupStatusResponse(authService.isInitialSetupRequired());
    }

    @PostMapping("/setup")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse setup(@Valid @RequestBody SetupRequest request) {
        return AuthResponse.from(authService.setupInitialAdministrator(
                request.username(), request.displayName(), request.password()));
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request) {
        return AuthResponse.from(authService.login(request.username(), request.password()));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestHeader("Authorization") String authorization, Authentication authentication) {
        MedPathUser user = (MedPathUser) authentication.getPrincipal();
        authService.logout(authorization.substring("Bearer ".length()), user);
    }

    @GetMapping("/me")
    public UserProfileResponse currentUser(Authentication authentication) {
        MedPathUser user = (MedPathUser) authentication.getPrincipal();
        return UserProfileResponse.from(authService.currentUser(user));
    }
}
