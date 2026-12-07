package com.medpath.lis.auth.service.impl;

import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.common.util.StaffCodeGenerator;
import com.medpath.lis.auth.constants.UserRole;
import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.repository.UserRepository;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.auth.service.StaffService;
import com.medpath.lis.auth.validation.PasswordPolicyValidator;
import com.medpath.lis.settings.service.OperatingModeService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class StaffServiceImpl implements StaffService {
    private static final Logger log = LoggerFactory.getLogger(StaffServiceImpl.class);
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordPolicyValidator passwordValidator;
    private final LocalTokenService tokenService;
    private final OperatingModeService operatingModeService;

    public StaffServiceImpl(UserRepository userRepository, PasswordEncoder passwordEncoder,
                            PasswordPolicyValidator passwordValidator, LocalTokenService tokenService,
                            OperatingModeService operatingModeService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.passwordValidator = passwordValidator;
        this.tokenService = tokenService;
        this.operatingModeService = operatingModeService;
    }

    @Override
    public List<MedPathUser> findAll() {
        ensureMultiStaffEnabled();
        return userRepository.findAll().stream().sorted(Comparator.comparing(MedPathUser::username)).toList();
    }

    @Override
    public synchronized MedPathUser create(String username, String displayName, String password, String role) {
        ensureMultiStaffEnabled();
        String normalizedUsername = normalizeUsername(username);
        validateRole(role);
        passwordValidator.validate(password);
        List<MedPathUser> users = new ArrayList<>(userRepository.findAll());
        if (users.stream().anyMatch(user -> user.username().equals(normalizedUsername))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A staff account with this username already exists.");
        }
        MedPathUser user = new MedPathUser(UUID.randomUUID(), StaffCodeGenerator.next(users), normalizedUsername, displayName.trim(),
                role, passwordEncoder.encode(password), true);
        users.add(user);
        userRepository.saveAll(users);
        log.info("Staff account created: username={}, userId={}, role={}", user.username(), user.id(), user.role());
        return user;
    }

    @Override
    public synchronized MedPathUser updateRole(UUID userId, String role, MedPathUser actor) {
        ensureMultiStaffEnabled();
        validateRole(role);
        MedPathUser target = findById(userId);
        if (target.id().equals(actor.id())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You cannot change your own administrator role.");
        }
        List<MedPathUser> users = new ArrayList<>(userRepository.findAll());
        if (isLastEnabledAdministrator(users, target) && !AuthConstants.ADMINISTRATOR_ROLE.equals(role)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "At least one enabled administrator must remain.");
        }
        MedPathUser updated = new MedPathUser(target.id(), target.staffCode(), target.username(), target.displayName(),
                role, target.passwordHash(), target.enabled());
        replace(users, updated);
        userRepository.saveAll(users);
        tokenService.revokeAllForUser(userId);
        log.info("Staff role updated: username={}, userId={}, role={}", updated.username(), userId, role);
        return updated;
    }

    @Override
    public synchronized MedPathUser updateStatus(UUID userId, boolean enabled, MedPathUser actor) {
        ensureMultiStaffEnabled();
        MedPathUser target = findById(userId);
        if (target.id().equals(actor.id()) && !enabled) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You cannot disable your own account.");
        }
        List<MedPathUser> users = new ArrayList<>(userRepository.findAll());
        if (!enabled && isLastEnabledAdministrator(users, target)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "At least one enabled administrator must remain.");
        }
        MedPathUser updated = new MedPathUser(target.id(), target.staffCode(), target.username(), target.displayName(),
                target.role(), target.passwordHash(), enabled);
        replace(users, updated);
        userRepository.saveAll(users);
        if (!enabled) tokenService.revokeAllForUser(userId);
        log.info("Staff account status updated: username={}, userId={}, enabled={}", updated.username(), userId, enabled);
        return updated;
    }

    @Override
    public synchronized void resetPassword(UUID userId, String password, MedPathUser actor) {
        ensureMultiStaffEnabled();
        MedPathUser target = findById(userId);
        if (target.id().equals(actor.id())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Use the signed-in account password workflow for your own password.");
        }
        passwordValidator.validate(password);
        List<MedPathUser> users = new ArrayList<>(userRepository.findAll());
        MedPathUser updated = new MedPathUser(target.id(), target.staffCode(), target.username(), target.displayName(),
                target.role(), passwordEncoder.encode(password), target.enabled());
        replace(users, updated);
        userRepository.saveAll(users);
        tokenService.revokeAllForUser(userId);
        log.info("Staff password reset: username={}, userId={}", updated.username(), userId);
    }

    private void ensureMultiStaffEnabled() {
        if (!operatingModeService.isMultiStaffEnabled()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Staff management is unavailable while Single-Operator Mode is active.");
        }
    }

    private MedPathUser findById(UUID userId) {
        return userRepository.findAll().stream().filter(user -> user.id().equals(userId)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Staff account was not found."));
    }

    private boolean isLastEnabledAdministrator(List<MedPathUser> users, MedPathUser target) {
        return target.enabled() && AuthConstants.ADMINISTRATOR_ROLE.equals(target.role())
                && users.stream().filter(MedPathUser::enabled)
                .filter(user -> AuthConstants.ADMINISTRATOR_ROLE.equals(user.role())).count() <= 1;
    }

    private void replace(List<MedPathUser> users, MedPathUser updated) {
        int index = -1;
        for (int i = 0; i < users.size(); i++) {
            if (users.get(i).id().equals(updated.id())) { index = i; break; }
        }
        if (index < 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Staff account was not found.");
        users.set(index, updated);
    }

    private void validateRole(String role) {
        if (!UserRole.isSupported(role)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported staff role.");
        }
    }

    private String normalizeUsername(String username) {
        return username.trim().toLowerCase(Locale.ROOT);
    }
}
