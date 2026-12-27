-- ============================================================================
-- Migration 0002: Secure Operator Key Verification & Outlet Status Updates
-- Run this ONCE in Supabase Dashboard -> SQL Editor (after 0001_initial_schema.sql)
-- ============================================================================

-- 1. Fix any existing rows where an OPEN outlet still has service_condition = 'NOT_APPLICABLE'
UPDATE public.outlet_status
SET service_condition = 'NORMAL'
WHERE operating_status = 'OPEN'
  AND service_condition = 'NOT_APPLICABLE';

-- 2. Verify an operator's access key for a specific outlet (returns TRUE or FALSE)
--    SECURITY DEFINER allows checking public.operator_keys without opening that table to browsers.
CREATE OR REPLACE FUNCTION public.verify_operator_key(
    p_outlet_id TEXT,
    p_access_key TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_clean_key TEXT;
    v_key_hash TEXT;
    v_is_valid BOOLEAN := FALSE;
BEGIN
    IF p_outlet_id IS NULL OR trim(p_outlet_id) = '' THEN
        RETURN FALSE;
    END IF;

    v_clean_key := trim(COALESCE(p_access_key, ''));
    IF v_clean_key = '' THEN
        RETURN FALSE;
    END IF;

    v_key_hash := encode(extensions.digest(convert_to(v_clean_key, 'UTF8'), 'sha256'), 'hex');

    SELECT EXISTS (
        SELECT 1
        FROM public.operator_keys k
        JOIN public.outlets o ON o.id = k.outlet_id
        WHERE k.outlet_id = p_outlet_id
          AND k.key_hash = v_key_hash
          AND k.is_active = TRUE
          AND k.revoked_at IS NULL
          AND o.is_active = TRUE
    )
    INTO v_is_valid;

    RETURN v_is_valid;
END;
$$;

-- 3. Update an outlet's live status after re-verifying the operator key on the server
CREATE OR REPLACE FUNCTION public.update_outlet_status(
    p_outlet_id TEXT,
    p_access_key TEXT,
    p_operating_status TEXT,
    p_service_condition TEXT DEFAULT 'NORMAL',
    p_crowd_level TEXT DEFAULT NULL,
    p_announcement TEXT DEFAULT ''
)
RETURNS public.outlet_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_is_authorized BOOLEAN := FALSE;
    v_final_service TEXT;
    v_final_crowd TEXT;
    v_clean_announcement TEXT;
    v_updated_row public.outlet_status;
BEGIN
    -- Always verify outlet + key hash on the server before writing
    v_is_authorized := public.verify_operator_key(p_outlet_id, p_access_key);
    IF NOT v_is_authorized THEN
        RAISE EXCEPTION 'Invalid or revoked access key for this outlet.'
            USING ERRCODE = '42501';
    END IF;

    -- Validate operational status
    IF p_operating_status NOT IN ('OPEN', 'CLOSED', 'ON_BREAK', 'TEMPORARILY_CLOSED') THEN
        RAISE EXCEPTION 'Invalid operating status: %', p_operating_status
            USING ERRCODE = '22023';
    END IF;

    -- Normalize service condition and crowd level to match business rules
    IF p_operating_status = 'OPEN' THEN
        v_final_service := COALESCE(NULLIF(trim(p_service_condition), ''), 'NORMAL');
        IF v_final_service NOT IN ('NORMAL', 'PARTIALLY_AVAILABLE', 'SERVICE_UNAVAILABLE') THEN
            RAISE EXCEPTION 'When outlet is OPEN, service condition must be NORMAL, PARTIALLY_AVAILABLE, or SERVICE_UNAVAILABLE.'
                USING ERRCODE = '22023';
        END IF;

        v_final_crowd := NULLIF(trim(COALESCE(p_crowd_level, '')), '');
        IF v_final_crowd IS NOT NULL AND v_final_crowd NOT IN ('LOW', 'MODERATE', 'HIGH') THEN
            RAISE EXCEPTION 'Invalid crowd level: %', v_final_crowd
                USING ERRCODE = '22023';
        END IF;
    ELSE
        v_final_service := 'NOT_APPLICABLE';
        v_final_crowd := NULL;
    END IF;

    -- Trim and validate announcement length (<= 140 chars)
    v_clean_announcement := trim(COALESCE(p_announcement, ''));
    IF char_length(v_clean_announcement) > 140 THEN
        RAISE EXCEPTION 'Announcement cannot exceed 140 characters.'
            USING ERRCODE = '22023';
    END IF;

    -- Insert or update the 1:1 status row atomically
    INSERT INTO public.outlet_status (
        outlet_id,
        operating_status,
        service_condition,
        crowd_level,
        announcement,
        last_confirmed_at,
        updated_at
    )
    VALUES (
        p_outlet_id,
        p_operating_status,
        v_final_service,
        v_final_crowd,
        v_clean_announcement,
        NOW(),
        NOW()
    )
    ON CONFLICT (outlet_id) DO UPDATE
    SET operating_status = EXCLUDED.operating_status,
        service_condition = EXCLUDED.service_condition,
        crowd_level = EXCLUDED.crowd_level,
        announcement = EXCLUDED.announcement,
        last_confirmed_at = NOW(),
        updated_at = NOW()
    RETURNING * INTO v_updated_row;

    RETURN v_updated_row;
END;
$$;

-- 4. Lock down default EXECUTE permissions and grant only to anon/authenticated
REVOKE ALL ON FUNCTION public.verify_operator_key(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_operator_key(TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_outlet_status(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_outlet_status(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- HOW TO ADD OR ROTATE OPERATOR KEYS (Run privately in Supabase SQL Editor)
-- Replace the placeholder strings with STRONG UNIQUE KEYS (do NOT commit real keys to GitHub!):
--
-- INSERT INTO public.operator_keys (outlet_id, key_hash)
-- VALUES
--   ('mfc',               encode(extensions.digest(convert_to('CHANGE-ME-MFC-KEY',   'UTF8'), 'sha256'), 'hex')),
--   ('amul',              encode(extensions.digest(convert_to('CHANGE-ME-AMUL-KEY',  'UTF8'), 'sha256'), 'hex')),
--   ('juice-center',      encode(extensions.digest(convert_to('CHANGE-ME-JUICE-KEY', 'UTF8'), 'sha256'), 'hex')),
--   ('super-market',      encode(extensions.digest(convert_to('CHANGE-ME-MART-KEY',  'UTF8'), 'sha256'), 'hex')),
--   ('library-photocopy', encode(extensions.digest(convert_to('CHANGE-ME-COPY-KEY',  'UTF8'), 'sha256'), 'hex'));
--
-- To revoke a key later:
-- UPDATE public.operator_keys
-- SET is_active = FALSE, revoked_at = NOW()
-- WHERE outlet_id = 'mfc' AND is_active = TRUE;
-- ============================================================================
