# medpath-lab

## Full UI audit

Run the reusable end-to-end UI audit skill with a prompt such as:

> Use `$medpath-ui-audit` to audit the full MedPath LIS app across mobile, iPad/tablet, and desktop. Test the workflows and print output, fix verified issues, and report any checks you could not run.

The project skill lives at [`.agents/skills/medpath-ui-audit/SKILL.md`](.agents/skills/medpath-ui-audit/SKILL.md). It covers route/workflow mapping, responsive browser checks, reload/session behavior, the existing Playwright suite, invoice/report print output, and evidence-based reporting.

