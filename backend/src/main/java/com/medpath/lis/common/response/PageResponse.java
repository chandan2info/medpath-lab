package com.medpath.lis.common.response;

import java.util.List;

/** Cursor-ready collection response used by list endpoints. */
public record PageResponse<T>(List<T> items, String nextCursor) {
    public PageResponse {
        items = List.copyOf(items);
        nextCursor = nextCursor == null ? "" : nextCursor;
    }
}
