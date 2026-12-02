package com.medpath.lis.order.constants;

import java.util.Set;

public final class OrderConstants {
    public static final String WORKSHEET_NAME = "Orders";
    public static final String ORDER_CODE_PREFIX = "ORD-";
    public static final String WORKBOOK_FILE_NAME = "Test_Orders.xlsx";
    public static final Set<String> ALLOWED_PRIORITIES = Set.of("routine", "urgent", "stat");

    private OrderConstants() {}
}
