-- Enable pgcrypto in Supabase's extensions schema for SHA-256 key hashing
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ============================================================================
-- TABLE 1: outlets (Static / rarely changing catalog data)
-- Uses readable slug IDs (e.g., 'library-photocopy') to match ?outlet=<id> URLs
-- ============================================================================
CREATE TABLE public.outlets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    image_url TEXT NOT NULL,
    regular_hours TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    display_order SMALLINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- TABLE 2: outlet_status (Frequently changing operational state)
-- Strict 1:1 relationship with outlets via PRIMARY KEY + FOREIGN KEY
-- ============================================================================
CREATE TABLE public.outlet_status (
    outlet_id TEXT PRIMARY KEY
        REFERENCES public.outlets(id) ON DELETE CASCADE,

    operating_status TEXT NOT NULL DEFAULT 'CLOSED'
        CHECK (operating_status IN ('OPEN', 'CLOSED', 'ON_BREAK', 'TEMPORARILY_CLOSED')),

    service_condition TEXT NOT NULL DEFAULT 'NOT_APPLICABLE'
        CHECK (service_condition IN ('NORMAL', 'PARTIALLY_AVAILABLE', 'SERVICE_UNAVAILABLE', 'NOT_APPLICABLE')),

    crowd_level TEXT NULL
        CHECK (crowd_level IS NULL OR crowd_level IN ('LOW', 'MODERATE', 'HIGH')),

    announcement TEXT NOT NULL DEFAULT ''
        CHECK (char_length(announcement) <= 140),

    last_confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Business rule enforced at DB level:
    -- Service condition and crowd level only apply when the outlet is OPEN
    CONSTRAINT chk_closed_outlet_has_no_live_metrics
        CHECK (
            operating_status = 'OPEN'
            OR (service_condition = 'NOT_APPLICABLE' AND crowd_level IS NULL)
        )
);

-- ============================================================================
-- TABLE 3: operator_keys (Restricted table for server-side key verification)
-- Stores ONLY cryptographic hashes, never plaintext keys
-- ============================================================================
CREATE TABLE public.operator_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    outlet_id TEXT NOT NULL
        REFERENCES public.outlets(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ NULL
);

-- Fast lookup for active keys belonging to an outlet
CREATE INDEX idx_operator_keys_outlet_active
    ON public.operator_keys (outlet_id)
    WHERE is_active = TRUE;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) & PERMISSIONS
-- Default stance: DENY EVERYTHING unless explicitly allowed
-- ============================================================================
ALTER TABLE public.outlets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outlet_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_keys ENABLE ROW LEVEL SECURITY;

-- 1. Students (anon) can ONLY READ active outlets
CREATE POLICY "Public can read active outlets"
    ON public.outlets
    FOR SELECT
    TO anon, authenticated
    USING (is_active = TRUE);

-- 2. Students (anon) can ONLY READ status rows of active outlets
CREATE POLICY "Public can read active outlet status"
    ON public.outlet_status
    FOR SELECT
    TO anon, authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.outlets o
            WHERE o.id = outlet_status.outlet_id
              AND o.is_active = TRUE
        )
    );

-- 3. No INSERT, UPDATE, or DELETE policies on outlets or outlet_status.
--    Result: Public browsers are strictly read-only.

-- 4. No policies at all on operator_keys, PLUS explicit privilege revocation.
--    Only server-side Edge Functions (using service_role) can access this table.
REVOKE ALL ON public.operator_keys FROM anon, authenticated;


-- Grant Layer 1 read-only privileges ONLY on the two public tables
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE public.outlets TO anon, authenticated;
GRANT SELECT ON TABLE public.outlet_status TO anon, authenticated;