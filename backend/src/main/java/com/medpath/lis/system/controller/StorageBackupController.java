package com.medpath.lis.system.controller;

import com.medpath.lis.common.constants.AppConstants;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.storage.LocalBackupService;
import org.springframework.http.MediaType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ContentDisposition;
import org.springframework.http.ResponseEntity;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;

@RestController
@RequestMapping(AppConstants.API_V1_BASE_PATH + "/system/storage")
@PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
public class StorageBackupController {
    private final LocalBackupService backupService;

    public StorageBackupController(LocalBackupService backupService) {
        this.backupService = backupService;
    }

    @PostMapping("/backups")
    public ApiEnvelope<LocalBackupService.BackupResult> createBackup() {
        return ApiEnvelope.of(backupService.createBackup());
    }

    @GetMapping("/backups")
    public ApiEnvelope<List<LocalBackupService.BackupInfo>> listBackups() {
        return ApiEnvelope.of(backupService.listBackups());
    }

    @GetMapping("/backups/{fileName:.+}")
    public ResponseEntity<Resource> downloadBackup(@org.springframework.web.bind.annotation.PathVariable String fileName) {
        Path backup = backupService.requireBackupFile(fileName);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(fileName).build().toString())
                .body(new FileSystemResource(backup));
    }

    @PostMapping(path = "/restore/prepare", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiEnvelope<LocalBackupService.RestorePlan> prepareRestore(
            @RequestPart("file") MultipartFile file) throws IOException {
        if (file.isEmpty()) throw new IllegalArgumentException("A backup archive is required.");
        return ApiEnvelope.of(backupService.prepareRestore(file.getInputStream()));
    }

    @PostMapping(path = "/restore/validate", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiEnvelope<LocalBackupService.RestorePreview> validateRestore(
            @RequestPart("file") MultipartFile file) throws IOException {
        if (file.isEmpty()) throw new IllegalArgumentException("A backup archive is required.");
        return ApiEnvelope.of(backupService.validateRestoreArchive(file.getInputStream()));
    }
}
