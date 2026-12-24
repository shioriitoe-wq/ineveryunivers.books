-- Allow discussion topics to point to a specific volume within a book.
ALTER TABLE public.hvezdny_sum_threads
    ADD COLUMN IF NOT EXISTS volume_id INTEGER NULL
    REFERENCES public.volumes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_hvezdny_sum_threads_volume
    ON public.hvezdny_sum_threads(volume_id);
