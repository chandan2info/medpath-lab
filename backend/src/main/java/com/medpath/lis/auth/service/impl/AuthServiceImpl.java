package com.medpath.lis.auth.service.impl;

import com.medpath.lis.common.exception.InitialSetupAlreadyCompletedException;
import com.medpath.lis.common.util.StaffCodeGenerator;
import com.medpath.lis.common.exception.InvalidCredentialsException;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.auth.security.LoginAttemptTracker;
import com.medpath.lis.auth.security.RolePermissions;
import com.medpath.lis.auth.service.AuthService;
import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.repository.UserRepository;
import com.medpath.lis.auth.validation.PasswordPolicyValidator;
import com.medpath.lis.settings.service.OperatingModeService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Service
public class AuthServiceImpl implements AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthServiceImpl.class);
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicyValidator passwordValidator;
    private final LocalTokenService tokenService;
    private final LoginAttemptTracker loginAttemptTracker;
    private final OperatingModeService operatingModeService;

    public AuthServiceImpl(UserRepository userRepository, PasswordEncoder passwordEncoder,
                           PasswordPolicyValidator passwordValidator, LocalTokenService tokenService,
                           LoginAttemptTracker loginAttemptTracker, OperatingModeService operatingModeService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.passwordValidator = passwordValidator;
        this.tokenService = tokenService;
        this.loginAttemptTracker = loginAttemptTracker;
        this.operatingModeService = operatingModeService;
    }

    @Override
    public boolean isInitialSetupRequired() {
        return userRepository.findAll().isEmpty();
    }

    @Override
    public synchronized AuthService.AuthSession setupInitialAdministrator(String username, String displayName,
                                                                           String rawPassword) {
        passwordValidator.validate(rawPassword);
        if (!userRepository.findAll().isEmpty()) throw new InitialSetupAlreadyCompletedException();
        MedPathUser administrator = new MedPathUser(UUID.randomUUID(), StaffCodeGenerator.next(userRepository.findAll()), normalizeUsername(username),
                displayName.trim(), AuthConstants.ADMINISTRATOR_ROLE, passwordEncoder.encode(rawPassword), true);
        userRepository.saveAll(List.of(administrator));
        log.info("Initial administrator configured: username={}, userId={}",
                administrator.username(), administrator.id());
        return createSession(administrator);
    }

    @Override
    public AuthSession login(String username, String rawPassword) {
        String normalizedUsername = normalizeUsername(username);
        if (loginAttemptTracker.isLocked(normalizedUsername)) {
            log.warn("Authentication rejected while temporary lockout is active: username={}", safeUsername(username));
            throw new InvalidCredentialsException();
        }

        Optional<MedPathUser> user = userRepository.findAll().stream()
                .filter(MedPathUser::enabled)
                .filter(candidate -> candidate.username().equals(normalizedUsername))
                .filter(candidate -> passwordEncoder.matches(rawPassword, candidate.passwordHash()))
                .findFirst();

        if (user.isEmpty()) {
            loginAttemptTracker.recordFailure(normalizedUsername);
            log.warn("Authentication failed: username={}", safeUsername(username));
            throw new InvalidCredentialsException();
        }

        MedPathUser authenticatedUser = user.get();
        if (!AuthConstants.ADMINISTRATOR_ROLE.equals(authenticatedUser.role())
                && !operatingModeService.isMultiStaffEnabled()) {
            loginAttemptTracker.recordFailure(normalizedUsername);
            log.warn("Staff authentication rejected because Multi-Staff Mode is disabled: userId={}",
                    authenticatedUser.id());
            throw new InvalidCredentialsException();
        }

        loginAttemptTracker.recordSuccess(normalizedUsername);
        log.info("Authentication successful: username={}, userId={}",
                authenticatedUser.username(), authenticatedUser.id());
        return createSession(authenticatedUser);
    }

    @Override
    public void logout(String accessToken, MedPathUser user) {
        tokenService.revoke(accessToken);
        if (user != null) log.info("User logged out: username={}, userId={}", user.username(), user.id());
    }

    @Override
    public AuthService.UserProfile currentUser(MedPathUser user) {
        return new AuthService.UserProfile(user.id().toString(), user.staffCode(), user.username(), user.displayName(), user.role(),
                RolePermissions.forRole(user.role()).stream().map(Enum::name).sorted().toList());
    }

    private AuthService.AuthSession createSession(MedPathUser user) {
        return new AuthService.AuthSession(tokenService.issue(user), AuthConstants.BEARER_TOKEN_TYPE,
                LocalTokenService.IDLE_TIMEOUT_SECONDS, user.id().toString(), user.staffCode(), user.username(),
                user.displayName(), user.role());
    }

    private String normalizeUsername(String username) {
        return username.trim().toLowerCase(Locale.ROOT);
    }

    private String safeUsername(String username) {
        if (username == null) return "<missing>";
        String safe = username.replaceAll("[\\r\\n\\t]", "_");
        return safe.substring(0, Math.min(safe.length(), AuthConstants.USERNAME_MAX_LENGTH));
    }
}
