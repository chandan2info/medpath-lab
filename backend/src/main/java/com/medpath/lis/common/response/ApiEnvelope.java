package com.medpath.lis.common.response;

import java.time.Instant;

/** Standard API response envelope with response metadata. */
public record ApiEnvelope<T>(T data, Meta meta) {
    public record Meta(String asOf) {}

    public static <T> ApiEnvelope<T> of(T data) {
        return new ApiEnvelope<>(data, new Meta(Instant.now().toString()));
    }
}
