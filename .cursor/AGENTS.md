# AGENTS.md — `.cursor/`

Cursor workspace rules for this repo.

- `rules/push-after-each-task.mdc` — after finishing any repo-changing task, commit the relevant files and push to `origin` on the current branch without waiting to be asked (no force pushes to main/master, no secrets, no config changes).
- `rules/google-calendar-reminders.mdc` — when Brandon asks for calendar reminders, add them directly to Google Calendar using the API tool `D:\Augmatic Holdings LLC\Tools\google-calendar\gcal.py` (service-account auth); never substitute an `.ics` file, Outlook COM, or manual browser clicks as the deliverable.
