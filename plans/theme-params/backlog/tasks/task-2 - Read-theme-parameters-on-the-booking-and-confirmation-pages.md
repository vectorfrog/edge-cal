---
id: TASK-2
title: Read theme parameters on the booking and confirmation pages
status: Done
assignee: []
created_date: '2026-12-14 21:03'
updated_date: '2026-12-14 21:11'
labels: []
dependencies:
  - TASK-1
references:
  - spec.md
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Worker at /home/kevin/Projects/workers/edge-cal. TDD with vitest. GET /book/:username/:event (src/routes/booking.ts) calls parseTheme(c.req.query()) and passes theme to bookingPage, which writes themeCss into :root. The redirect after a booking becomes '/booking/confirmed?id=' + id + themeQuery, built on the server and embedded with jsString. GET /booking/confirmed reads the theme the same way. src/templates/confirmation.ts moves its colors to the same variable names and takes the theme. Add route tests in src/routes/booking.test.ts and template tests. Update the README embed section with the parameter table and an example.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A themed URL renders the overrides in :root and an unthemed URL renders the same HTML as before this task
- [ ] #2 Bad values never appear in the response body and never cause an error
- [ ] #3 The confirmation redirect carries only validated theme values
- [ ] #4 The confirmation page uses the theme
- [ ] #5 README documents the parameters
- [ ] #6 npm test and npm run typecheck pass
<!-- AC:END -->
