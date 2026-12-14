---
id: TASK-1
title: Add theme module and derive every booking page color from variables
status: Done
assignee: []
created_date: '2026-12-14 21:03'
updated_date: '2026-12-14 21:11'
labels: []
dependencies: []
references:
  - spec.md
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Worker at /home/kevin/Projects/workers/edge-cal. TDD with vitest. (1) Create src/theme.ts with parseTheme, themeCss, themeQuery and a contrast helper as in plans/theme-params/spec.md, plus src/theme.test.ts. (2) Refactor the stylesheet in src/templates/booking-page.ts so no color literal remains outside :root: replace rgba(16,185,129,a) with color-mix(in srgb, var(--color-accent) N%, transparent), #059669 with a derived --color-accent-strong, #f0fdf4 with a derived accent tint over surface, #d4d4d8 and #a1a1aa with mixes of text and surface, white text on accent with var(--color-accent-text), and the body gradient with the variables. With no theme the page must look the same as before: pick mix percentages that reproduce the old values closely. No theme parameter is read yet in this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 theme.test.ts covers valid hex, upper case, bad values (red, #ff0000, fff, CSS and script injection strings), auto contrast, and themeQuery
- [ ] #2 No hex or rgba accent literal remains outside :root in booking-page.ts
- [ ] #3 npm test and npm run typecheck pass
<!-- AC:END -->
