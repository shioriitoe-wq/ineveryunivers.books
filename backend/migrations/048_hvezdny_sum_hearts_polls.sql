CREATE TABLE IF NOT EXISTS public.hvezdny_sum_thread_likes (
    id BIGSERIAL PRIMARY KEY,
    thread_id BIGINT NOT NULL REFERENCES public.hvezdny_sum_threads(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_hs_thread_like UNIQUE (thread_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_hs_thread_likes_thread ON public.hvezdny_sum_thread_likes(thread_id);

CREATE TABLE IF NOT EXISTS public.hvezdny_sum_polls (
    id BIGSERIAL PRIMARY KEY,
    thread_id BIGINT NOT NULL UNIQUE REFERENCES public.hvezdny_sum_threads(id) ON DELETE CASCADE,
    question VARCHAR(180) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.hvezdny_sum_poll_options (
    id BIGSERIAL PRIMARY KEY,
    poll_id BIGINT NOT NULL REFERENCES public.hvezdny_sum_polls(id) ON DELETE CASCADE,
    option_text VARCHAR(100) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_hs_poll_options_poll ON public.hvezdny_sum_poll_options(poll_id, sort_order);
CREATE TABLE IF NOT EXISTS public.hvezdny_sum_poll_votes (
    id BIGSERIAL PRIMARY KEY,
    poll_id BIGINT NOT NULL REFERENCES public.hvezdny_sum_polls(id) ON DELETE CASCADE,
    option_id BIGINT NOT NULL REFERENCES public.hvezdny_sum_poll_options(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_hs_poll_vote UNIQUE (poll_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_hs_poll_votes_option ON public.hvezdny_sum_poll_votes(option_id);
