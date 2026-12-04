package com.medpath.lis.catalog;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.catalog.controller.TestCatalogController;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.system.service.AdminAuditService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class TestCatalogControllerAuditTest {
    @TempDir Path temporaryDirectory;

    @Test
    void recordsAdministratorAndActionWhenTemplateIsDownloaded() {
        AdminAuditService auditService = new AdminAuditService(new StorageProperties(temporaryDirectory.toString()));
        TestCatalogController controller = new TestCatalogController(
                mock(TestCatalogService.class),
                mock(ExcelTestCatalogRepository.class),
                mock(ExcelTestPackageRepository.class),
                auditService);
        MedPathUser user = new MedPathUser(UUID.randomUUID(), "lab-admin", "Lab Administrator",
                "ADMINISTRATOR", "not-used", true);
        Authentication authentication = new UsernamePasswordAuthenticationToken(user, null, List.of());

        var response = controller.downloadTemplate(authentication);

        assertEquals(200, response.getStatusCode().value());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 0);

        var activity = auditService.findRecent().get(0);
        assertEquals("lab-admin", activity.actor());
        assertEquals("TEST_MASTER_TEMPLATE_DOWNLOAD", activity.action());
        assertEquals("TEST_MASTER", activity.module());
        assertEquals("SUCCESS", activity.status());
    }
}
