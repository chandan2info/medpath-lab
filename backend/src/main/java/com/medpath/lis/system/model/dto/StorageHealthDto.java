package com.medpath.lis.system.model.dto;

import java.time.Instant;

public record StorageHealthDto(
        String storageMode,
        boolean dataDirectoryAvailable,
        Instant checkedAt,
        Instant lastSuccessfulWriteAt,
        Instant lastFailureAt,
        String lastFailure,
        Long usableSpaceBytes
) {}
