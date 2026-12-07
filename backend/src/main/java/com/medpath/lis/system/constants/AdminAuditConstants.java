package com.medpath.lis.system.constants;

public final class AdminAuditConstants {
    public static final String AUDIT_FILE_NAME = "Admin_Activity.xlsx";
    public static final String WORKSHEET_NAME = "Activity";
    public static final int MAX_RECENT_ENTRIES = 100;

    public static final String TIMESTAMP_HEADER = "timestamp";
    public static final String ACTOR_HEADER = "administrator";
    public static final String ACTION_HEADER = "action";
    public static final String MODULE_HEADER = "module";
    public static final String DESCRIPTION_HEADER = "description";
    public static final String STATUS_HEADER = "status";

    public static final String STATUS_SUCCESS = "SUCCESS";
    public static final String STATUS_FAILED = "FAILED";

    private AdminAuditConstants() {}
}
