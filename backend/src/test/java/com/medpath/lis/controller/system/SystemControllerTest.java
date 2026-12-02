package com.medpath.lis.controller.system;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.TestPropertySource;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@TestPropertySource(properties = "medpath.features.multi-staff.enabled=false")
@AutoConfigureMockMvc
class SystemControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void returnsLocalFirstSystemInformation() throws Exception {
        mockMvc.perform(get("/api/v1/system/info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.application").value("MedPath LIS"))
                .andExpect(jsonPath("$.mode").value("local-first"))
                .andExpect(jsonPath("$.status").value("running"));
    }

    @Test
    void rejectsCurrentUserRequestWithoutBearerTokenWithUnauthorized() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsInvalidBearerTokenWithUnauthorized() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer invalid-token"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void operatingModeSettingsRejectsAuthenticatedUserWithoutSettingsPermission() throws Exception {
        mockMvc.perform(get("/api/v1/system/settings/operating-mode")
                        .with(SecurityMockMvcRequestPostProcessors.user("technician")
                                .authorities(new SimpleGrantedAuthority("RESULT_ENTER"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void operatingModeSettingsKeepsMultiStaffDisabledForPhaseOne() throws Exception {
        mockMvc.perform(get("/api/v1/system/settings/operating-mode")
                        .with(SecurityMockMvcRequestPostProcessors.user("admin")
                                .authorities(new SimpleGrantedAuthority("SETTINGS_MANAGE"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.multiStaffEnabled").value(false));
    }

    @Test
    void operatingModeSettingsUpdateRejectsUserWithoutSettingsPermission() throws Exception {
        mockMvc.perform(put("/api/v1/system/settings/operating-mode")
                        .contentType("application/json")
                        .content("{\"multiStaffEnabled\":true}")
                        .with(SecurityMockMvcRequestPostProcessors.user("technician")
                                .authorities(new SimpleGrantedAuthority("RESULT_ENTER"))))
                .andExpect(status().isForbidden());
    }
}
