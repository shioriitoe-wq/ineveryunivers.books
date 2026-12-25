-- Optional local time displayed beside each calendar event's rubric.
ALTER TABLE calendar_events
    ADD COLUMN IF NOT EXISTS event_time TIME NULL;
