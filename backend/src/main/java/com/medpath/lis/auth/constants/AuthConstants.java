package com.medpath.lis.auth.constants;

public final class AuthConstants {
    public static final String ADMINISTRATOR_ROLE = "ADMINISTRATOR";
    public static final String BEARER_TOKEN_TYPE = "Bearer";
    public static final int USERNAME_MAX_LENGTH = 40;
    public static final int PASSWORD_MIN_LENGTH = 12;
    public static final int BCRYPT_MAX_PASSWORD_BYTES = 72;

    private AuthConstants() {}
}
