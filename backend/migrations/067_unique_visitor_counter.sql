CREATE TABLE IF NOT EXISTS public.visitor_counter_visitors (
    visitor_id UUID PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visitor_counter_visitors_created_at
    ON public.visitor_counter_visitors (created_at);
