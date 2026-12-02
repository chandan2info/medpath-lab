package com.medpath.lis.common.api;

import java.util.List;

public record PageResponse<T>(List<T> items, String nextCursor) {
    public PageResponse {
        items = List.copyOf(items);
        nextCursor = nextCursor == null ? "" : nextCursor;
    }
}
