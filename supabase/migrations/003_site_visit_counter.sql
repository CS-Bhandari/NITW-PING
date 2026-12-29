-- 1. Single fixed row for today's site visits (id is locked to 1 forever)
CREATE TABLE public.site_visit_counter (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    stat_date DATE NOT NULL,
    visit_count INTEGER NOT NULL DEFAULT 0
);

-- Keep it completely private (no browser read or write access)
ALTER TABLE public.site_visit_counter ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_visit_counter FROM anon, authenticated;

-- 2. Function to add +1 (automatically resets to 1 after 12:00 AM IST)
CREATE OR REPLACE FUNCTION public.record_site_visit()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today_ist DATE := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
    INSERT INTO public.site_visit_counter (id, stat_date, visit_count)
    VALUES (1, v_today_ist, 1)
    ON CONFLICT (id) DO UPDATE
    SET stat_date = v_today_ist,
        visit_count = CASE
            WHEN public.site_visit_counter.stat_date = v_today_ist
                THEN public.site_visit_counter.visit_count + 1
            ELSE 1
        END;
END;
$$;

REVOKE ALL ON FUNCTION public.record_site_visit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_site_visit() TO anon, authenticated;