-- Optional illustration attached to a Hvězdný šum discussion thread.
ALTER TABLE public.hvezdny_sum_threads
    ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';
