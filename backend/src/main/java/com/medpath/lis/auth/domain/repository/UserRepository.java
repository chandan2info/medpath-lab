package com.medpath.lis.auth.domain.repository;

import com.medpath.lis.auth.domain.model.MedPathUser;
import java.util.List;

/** Persistence port for local user accounts. */
public interface UserRepository {
    List<MedPathUser> findAll();
    void saveAll(List<MedPathUser> users);
}
