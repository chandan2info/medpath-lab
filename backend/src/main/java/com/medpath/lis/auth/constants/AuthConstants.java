package com.medpath.lis.auth.constants;

public final class AuthConstants {
    public static final String ADMINISTRATOR_ROLE = "ADMINISTRATOR";
    public static final String BEARER_TOKEN_TYPE = "Bearer";
    public static final int USERNAME_MAX_LENGTH = 40;
    public static final int PASSWORD_MIN_LENGTH = 12;
    public static final int BCRYPT_MAX_PASSWORD_BYTES = 72;
    public static final int MAX_FAILED_LOGIN_ATTEMPTS = 5;
    public static final long LOGIN_LOCKOUT_MINUTES = 15;
    public static final int MAX_TRACKED_LOGIN_IDENTIFIERS = 10_000;

    private AuthConstants() {}
}
