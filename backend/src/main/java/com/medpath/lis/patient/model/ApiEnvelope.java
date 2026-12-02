package com.medpath.lis.patient.model;

import java.time.Instant;

public record ApiEnvelope<T>(T data, Meta meta) {
    public record Meta(String asOf) {}
    public static <T> ApiEnvelope<T> of(T data) {
        return new ApiEnvelope<>(data, new Meta(Instant.now().toString()));
    }
}
