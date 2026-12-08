package com.medpath.lis.auth.security;

import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.auth.constants.Permission;
import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.settings.service.OperatingModeService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

@Component
public class BearerTokenFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(BearerTokenFilter.class);
    private final LocalTokenService tokenService;
    private final OperatingModeService operatingModeService;

    public BearerTokenFilter(LocalTokenService tokenService, OperatingModeService operatingModeService) {
        this.tokenService = tokenService;
        this.operatingModeService = operatingModeService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            boolean policyRead = request.getRequestURI().endsWith("/system/settings/session-timeout/effective");
            var user = tokenService.authenticate(token, !policyRead);
            if (user.isPresent()) {
                MedPathUser authenticatedUser = user.get();
                if (!AuthConstants.ADMINISTRATOR_ROLE.equals(authenticatedUser.role())
                        && !operatingModeService.isMultiStaffEnabled()) {
                    tokenService.revoke(token);
                    log.info("Revoked staff request because Multi-Staff Mode is disabled: userId={}",
                            authenticatedUser.id());
                } else {
                    List<SimpleGrantedAuthority> authorities = new ArrayList<>();
                    authorities.add(new SimpleGrantedAuthority("ROLE_" + authenticatedUser.role()));
                    RolePermissions.forRole(authenticatedUser.role()).stream()
                            .map(Permission::name)
                            .map(SimpleGrantedAuthority::new)
                            .forEach(authorities::add);
                    var authentication = new UsernamePasswordAuthenticationToken(
                            authenticatedUser, null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            } else {
                log.debug("Rejected invalid or expired bearer token for path={}", request.getRequestURI());
            }
        }
        chain.doFilter(request, response);
    }
}
