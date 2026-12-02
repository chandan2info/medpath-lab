package com.medpath.lis.auth.validation;

import com.medpath.lis.auth.constants.AuthConstants;
import org.springframework.stereotype.Component;
import java.nio.charset.StandardCharsets;

@Component
public class PasswordPolicyValidator {
    public void validate(String password) {
        if (password == null || password.length() < AuthConstants.PASSWORD_MIN_LENGTH) {
            throw new IllegalArgumentException("Password must contain at least 12 characters.");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > AuthConstants.BCRYPT_MAX_PASSWORD_BYTES) {
            throw new IllegalArgumentException("Password must not exceed 72 UTF-8 bytes.");
        }
    }
}
