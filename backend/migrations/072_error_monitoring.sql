CREATE TABLE IF NOT EXISTS public.monitoring_error_events (
    id BIGSERIAL PRIMARY KEY,
    fingerprint TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'critical',
    source TEXT NOT NULL,
    error_type TEXT NOT NULL,
    message TEXT NOT NULL,
    path TEXT,
    status_code INTEGER,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    emailed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_monitoring_error_events_unsent
    ON public.monitoring_error_events (occurred_at)
    WHERE emailed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_monitoring_error_events_fingerprint
    ON public.monitoring_error_events (fingerprint, occurred_at DESC);
