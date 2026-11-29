# Project agent guidance

When asked for a full MedPath LIS UI audit, responsive review, or end-to-end test pass, use the project skill at [.agents/skills/medpath-ui-audit/SKILL.md](.agents/skills/medpath-ui-audit/SKILL.md). Invoke it explicitly with `$medpath-ui-audit` when requested. The skill requires real browser checks across mobile, tablet, and desktop, workflow/data verification, and actual receipt/report print inspection where available. Report any coverage that could not be exercised; a successful build alone is not UI verification.
