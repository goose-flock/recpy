# recpy-timer-service

The cooking timers while Recpy is closed. Android only; on web `TimerAlerts.web.ts` does nothing and
timers run in the page.

- `RecpyTimerService` is a foreground service of type `specialUse` (manifest property
  `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`). It starts when JS syncs a non-empty card list while the app is in the foreground,
  holds a partial wake lock only while a timer runs, and stops when nothing runs or rings.
- One notification per timer on channel `cook-timer-live` (low importance, silent): a collapsed card (label, step line,
  violet `Chronometer` countdown) and an expanded one (large countdown, a bar that drains from full, refreshed every 15 s,
  "Then: ..."), actions `-1 MIN`, `+1 MIN`, `DONE`; tap opens `recpy://cook/<recipeId>`.
- The ring at `endsAt`: a notification on channel `cook-timer-ring` (high importance, `CATEGORY_ALARM`, `STOP` and `+1 MIN`)
  plus the default alarm sound with `USAGE_ALARM` audio attributes and a vibration pattern, played by the service so they
  repeat for up to 60 s, or until the user taps the card, `STOP`, or opens Recpy (the next JS `sync` no longer lists the
  timer). Alarm audio passes Do Not Disturb with the system's default settings (alarms allowed); this note lives here, not
  on screen.
- No `SCHEDULE_EXACT_ALARM` or `USE_EXACT_ALARM`. If a device shows the service alone ringing late, adding
  one is a decision to make then.
- JS API (`index.ts`): `sync(cardsJson)` replaces the list (JSON of `TimerCard[]`), `stopAll()`, `drainActions()` returns
  the actions tapped while nobody listened (JSON of `{ timerId, kind, at }[]`, each once), and the `onAction` event fires for
  taps while JS listens. A card action changes the service's own list first (new end time, card and ring answer at once),
  then goes to JS as an event if JS listens, else into the queue. State (timers and queue) is kept in SharedPreferences.
- Log tag `RecpyTimer`: `ring <label> endsAt=<ms> now=<ms> late=<ms>` is what a device check reads.

Which cards to show, and what an action means for the database, is decided in `src/features/timers/alertsCore.ts`; this
module only draws, counts and rings.
