package com.medpath.lis.auth.security;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.constants.Permission;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Component
public class BearerTokenFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(BearerTokenFilter.class);
    private final LocalTokenService tokenService;

    public BearerTokenFilter(LocalTokenService tokenService) {
        this.tokenService = tokenService;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain
    ) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            var user = tokenService.authenticate(header.substring(7));
            if (user.isPresent()) {
                var authenticatedUser = user.get();
                List<SimpleGrantedAuthority> authorities = new ArrayList<>();
                authorities.add(new SimpleGrantedAuthority("ROLE_" + authenticatedUser.role()));
                RolePermissions.forRole(authenticatedUser.role()).stream()
                        .map(Permission::name)
                        .map(SimpleGrantedAuthority::new)
                        .forEach(authorities::add);
                var authentication = new UsernamePasswordAuthenticationToken(
                        authenticatedUser, null, authorities
                );
                SecurityContextHolder.getContext().setAuthentication(authentication);
            } else {
                log.debug("Rejected invalid or expired bearer token for path={}", request.getRequestURI());
            }
        }
        chain.doFilter(request, response);
    }
}
