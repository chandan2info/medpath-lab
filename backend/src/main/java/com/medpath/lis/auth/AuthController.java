package com.medpath.lis.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final LocalUserStore userStore;
    private final LocalTokenService tokenService;

    public AuthController(LocalUserStore userStore, LocalTokenService tokenService) {
        this.userStore = userStore;
        this.tokenService = tokenService;
    }

    public record SetupRequest(
            @NotBlank @Size(min = 3, max = 40) String username,
            @NotBlank @Size(min = 2, max = 80) String displayName,
            @NotBlank @Size(min = 12, max = 128) String password
    ) {}

    public record LoginRequest(
            @NotBlank String username,
            @NotBlank String password
    ) {}

    public record AuthResponse(
            String accessToken,
            String tokenType,
            long expiresInSeconds,
            String userId,
            String username,
            String displayName,
            String role
    ) {}

    @GetMapping("/setup-status")
    public Map<String, Boolean> setupStatus() {
        return Map.of("setupRequired", userStore.isInitialSetupRequired());
    }

    @PostMapping("/setup")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse setup(@Valid @RequestBody SetupRequest request) {
        try {
            MedPathUser user = userStore.createInitialAdministrator(
                    request.username(), request.displayName(), request.password()
            );
            return response(user);
        } catch (IllegalStateException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Initial administrator is already configured.");
        }
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request) {
        MedPathUser user = userStore.authenticate(request.username(), request.password())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid username or password."));
        return response(user);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestHeader(value = "Authorization", required = false) String authorization) {
        if (authorization != null && authorization.startsWith("Bearer ")) {
            tokenService.revoke(authorization.substring(7));
        }
    }

    @GetMapping("/me")
    public Map<String, String> currentUser(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof MedPathUser user)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return Map.of(
                "userId", user.id().toString(),
                "username", user.username(),
                "displayName", user.displayName(),
                "role", user.role()
        );
    }

    private AuthResponse response(MedPathUser user) {
        return new AuthResponse(
                tokenService.issue(user),
                "Bearer",
                LocalTokenService.IDLE_TIMEOUT_SECONDS,
                user.id().toString(),
                user.username(),
                user.displayName(),
                user.role()
        );
    }
}
