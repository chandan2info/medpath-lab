package com.medpath.lis.system.controller;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@TestPropertySource(properties = "medpath.features.multi-staff.enabled=false")
@AutoConfigureMockMvc
class StorageHealthControllerTest {
    @Autowired private MockMvc mockMvc;

    @Test
    void requiresSettingsPermission() throws Exception {
        mockMvc.perform(get("/api/v1/system/storage/health")
                        .with(SecurityMockMvcRequestPostProcessors.user("technician")
                                .authorities(new SimpleGrantedAuthority("RESULT_ENTER"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void returnsPathFreeStorageHealthToAdministrator() throws Exception {
        mockMvc.perform(get("/api/v1/system/storage/health")
                        .with(SecurityMockMvcRequestPostProcessors.user("admin")
                                .authorities(new SimpleGrantedAuthority("SETTINGS_MANAGE"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.storageMode").value("LOCAL_EXCEL"))
                .andExpect(jsonPath("$.dataDirectoryAvailable").value(true))
                .andExpect(jsonPath("$.checkedAt").exists())
                .andExpect(jsonPath("$.usableSpaceBytes").isNumber());
    }
}
