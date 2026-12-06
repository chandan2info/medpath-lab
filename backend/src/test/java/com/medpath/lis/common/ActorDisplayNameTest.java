package com.medpath.lis.common;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.util.ActorDisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ActorDisplayNameTest {
    @Test
    void resolvesDisplayNameAndStaffCodeWithoutSerializingInternalUser() {
        MedPathUser user = new MedPathUser(UUID.randomUUID(), "STF-00001", "chandan",
                "Chandan Kumar", "ADMINISTRATOR", "sensitive-password-hash", true);
        var authentication = new UsernamePasswordAuthenticationToken(user, null, List.of());

        String label = ActorDisplayName.from(authentication);

        assertThat(label).isEqualTo("Chandan Kumar (STF-00001)");
        assertThat(label).doesNotContain(user.id().toString(), "sensitive-password-hash", "MedPathUser[");
    }

    @Test
    void usesSafeFallbackWhenAuthenticationIsMissingOrPrincipalIsNotReadable() {
        assertThat(ActorDisplayName.from(null)).isEqualTo("Local operator");
        var authentication = new UsernamePasswordAuthenticationToken(new Object(), null, List.of());
        assertThat(ActorDisplayName.from(authentication)).isEqualTo("Authorized operator");
    }
}
