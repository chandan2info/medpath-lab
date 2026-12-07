#!/usr/bin/env python3
"""Create deterministic Excel master fixtures for isolated Playwright E2E only."""
import sys
from pathlib import Path
from openpyxl import Workbook

configuration = Path(sys.argv[1])
configuration.mkdir(parents=True, exist_ok=True)

catalog = Workbook()
sheet = catalog.active
sheet.title = "Tests"
sheet.append(["id", "name", "category", "pricePaise", "tatHours", "tubeType", "sampleType", "preparation", "active"])
sheet.append(["CBC", "Complete blood count", "Haematology", 20000, 4, "EDTA", "Whole blood", "None", True])
catalog.save(configuration / "Test_Master.xlsx")

packages = Workbook()
package_sheet = packages.active
package_sheet.title = "Packages"
package_sheet.append(["id", "name", "testIds", "active"])
packages.save(configuration / "Test_Packages.xlsx")

print(f"Created isolated E2E catalogue fixtures in {configuration}")
