package com.medpath.lis.system.controller;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/admin")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class AdminActivityController {
    private static final int MAX_ENTRIES = 100;
    private final Path root;

    public AdminActivityController(StorageProperties storage) {
        this.root = storage.getRoot().toAbsolutePath().normalize();
    }

    @GetMapping("/activity")
    public ApiEnvelope<List<ActivityEntry>> activities() throws IOException {
        Path audit = root.resolve(StorageConstants.SYSTEM_DIRECTORY).resolve("data-reset-audit.log").normalize();
        if (!audit.startsWith(root) || Files.isSymbolicLink(audit)
                || !Files.isRegularFile(audit, LinkOption.NOFOLLOW_LINKS)) {
            return ApiEnvelope.of(List.of());
        }
        List<String> lines = Files.readAllLines(audit);
        List<ActivityEntry> entries = new ArrayList<>();
        for (String line : lines.stream().filter(value -> !value.isBlank()).sorted(Comparator.reverseOrder()).limit(MAX_ENTRIES).toList()) {
            entries.add(parse(line));
        }
        return ApiEnvelope.of(entries);
    }

    private ActivityEntry parse(String line) {
        String[] parts = line.split("\\s+\\|\\s+", 3);
        String timestamp = parts.length > 0 ? parts[0] : "";
        String actor = "administrator";
        int deletedFiles = 0;
        if (parts.length > 1 && parts[1].startsWith("actor=")) actor = parts[1].substring("actor=".length());
        if (parts.length > 2 && parts[2].startsWith("deletedFiles=")) {
            try { deletedFiles = Integer.parseInt(parts[2].substring("deletedFiles=".length())); }
            catch (NumberFormatException ignored) { deletedFiles = 0; }
        }
        return new ActivityEntry(timestamp, actor, deletedFiles);
    }

    public record ActivityEntry(String timestamp, String actor, int deletedFiles) {}
}
