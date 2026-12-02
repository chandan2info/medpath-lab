package com.medpath.lis.catalog.repository;
import com.medpath.lis.catalog.model.dto.TestCatalogDto;
import java.util.List;
import java.util.Optional;
/** Persistence port for the test master. */
public interface TestCatalogRepository {
 List<TestCatalogDto> findActive();
 Optional<TestCatalogDto> findById(String id);
}
