/**
 * Live Supabase Data Access Layer for NITW-PING.
 * Fetches public outlet catalog + operational status from PostgreSQL
 * and maps snake_case database columns to the UI's camelCase fields.
 */

const OUTLET_SELECT_QUERY = `
    id,
    name,
    category,
    location,
    image_url,
    regular_hours,
    display_order,
    outlet_status (
        operating_status,
        service_condition,
        crowd_level,
        announcement,
        last_confirmed_at,
        updated_at
    )
`;

function mapOutletRow(row) {
    // Handles 1:1 relation whether PostgREST returns an object or a 1-item array
    const status = Array.isArray(row.outlet_status)
        ? row.outlet_status[0]
        : row.outlet_status;

    return {
        id: row.id,
        name: row.name,
        category: row.category,
        location: row.location,
        image: row.image_url,
        regularHours: row.regular_hours,
        operatingStatus: status ? status.operating_status : "CLOSED",
        serviceCondition: status ? status.service_condition : "NOT_APPLICABLE",
        crowdLevel: status ? status.crowd_level : null,
        announcement: status ? (status.announcement || "") : "",
        lastConfirmedAt: status ? status.last_confirmed_at : null
    };
}

// Short-lived sessionStorage cache for public student pages (opt-in via useCache = true).
// Operator pages leave useCache unset so they always read fresh database data.
const OUTLET_CACHE_KEY = "time_teller_outlets_cache_v1";
const OUTLET_CACHE_MAX_AGE_MS = 30000; // 30 seconds

function readCachedOutlets() {
    try {
        const raw = window.sessionStorage.getItem(OUTLET_CACHE_KEY);
        if (!raw) {
            return null;
        }
        const cache = JSON.parse(raw);
        if (!cache || !Array.isArray(cache.outlets) || typeof cache.savedAt !== "number") {
            return null;
        }
        const ageMs = Date.now() - cache.savedAt;
        if (ageMs > OUTLET_CACHE_MAX_AGE_MS) {
            return null;
        }
        return cache.outlets;
    } catch (error) {
        return null;
    }
}

function saveCachedOutlets(outlets) {
    try {
        const cache = {
            savedAt: Date.now(),
            outlets: outlets
        };
        window.sessionStorage.setItem(OUTLET_CACHE_KEY, JSON.stringify(cache));
    } catch (error) {
        // Ignore storage errors if blocked
    }
}

function clearCachedOutlets() {
    try {
        window.sessionStorage.removeItem(OUTLET_CACHE_KEY);
    } catch (error) {
        // Ignore storage errors
    }
}

// Fetch all active outlets ordered by display_order
window.fetchAllOutlets = async function fetchAllOutlets(useCache) {
    if (useCache) {
        const cached = readCachedOutlets();
        if (cached) {
            return cached;
        }
    }

    const { data, error } = await window.supabaseClient
        .from("outlets")
        .select(OUTLET_SELECT_QUERY)
        .eq("is_active", true)
        .order("display_order", { ascending: true });

    if (error) {
        throw error;
    }

    const outlets = (data || []).map(mapOutletRow);
    saveCachedOutlets(outlets);
    return outlets;
};

// Fetch a single active outlet by slug id (e.g., "library-photocopy")
window.fetchOutletById = async function fetchOutletById(outletId, useCache) {
    if (!outletId) {
        return null;
    }

    if (useCache) {
        const cached = readCachedOutlets();
        if (cached) {
            for (const outlet of cached) {
                if (outlet.id === outletId) {
                    return outlet;
                }
            }
        }
    }

    const { data, error } = await window.supabaseClient
        .from("outlets")
        .select(OUTLET_SELECT_QUERY)
        .eq("id", outletId)
        .eq("is_active", true)
        .maybeSingle();

    if (error) {
        throw error;
    }

    return data ? mapOutletRow(data) : null;
};

// Operator key verification & live status update via server-side PostgreSQL RPC functions.
// public.operator_keys stays locked, and public.outlet_status stays read-only for anon.
const OPERATOR_SESSION_STORAGE_KEY = "time_teller_operator_session_v1";

window.saveOperatorSession = function saveOperatorSession(outletId, accessKey) {
    try {
        const sessionData = {
            outletId: outletId,
            accessKey: accessKey
        };
        window.sessionStorage.setItem(OPERATOR_SESSION_STORAGE_KEY, JSON.stringify(sessionData));
    } catch (error) {
        // Ignore storage errors if blocked
    }
};

window.getOperatorSessionKey = function getOperatorSessionKey(outletId) {
    try {
        const raw = window.sessionStorage.getItem(OPERATOR_SESSION_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const sessionData = JSON.parse(raw);
        if (!sessionData || sessionData.outletId !== outletId || !sessionData.accessKey) {
            return null;
        }
        return sessionData.accessKey;
    } catch (error) {
        return null;
    }
};

window.clearOperatorSession = function clearOperatorSession() {
    try {
        window.sessionStorage.removeItem(OPERATOR_SESSION_STORAGE_KEY);
    } catch (error) {
        // Ignore storage errors
    }
};

window.verifyOperatorKey = async function verifyOperatorKey(outletId, accessKey) {
    const { data, error } = await window.supabaseClient.rpc("verify_operator_key", {
        p_outlet_id: outletId,
        p_access_key: accessKey
    });

    if (error) {
        throw error;
    }

    return data === true;
};

window.updateOutletStatus = async function updateOutletStatus(outletId, accessKey, statusUpdate) {
    const { data, error } = await window.supabaseClient.rpc("update_outlet_status", {
        p_outlet_id: outletId,
        p_access_key: accessKey,
        p_operating_status: statusUpdate.operatingStatus,
        p_service_condition: statusUpdate.serviceCondition,
        p_crowd_level: statusUpdate.crowdLevel,
        p_announcement: statusUpdate.announcement
    });

    if (error) {
        throw error;
    }

    clearCachedOutlets();

    return {
        id: data.outlet_id,
        operatingStatus: data.operating_status,
        serviceCondition: data.service_condition,
        crowdLevel: data.crowd_level,
        announcement: data.announcement || "",
        lastConfirmedAt: data.last_confirmed_at
    };
};


// 4. DISPLAY & TIME FORMATTING HELPERS
const STALE_THRESHOLD_MINUTES = 180; // 3 hours

const STATUS_LABELS = {
    OPEN: { label: "Open", tone: "open" },
    CLOSED: { label: "Closed", tone: "closed" },
    ON_BREAK: { label: "On Break", tone: "break" },
    TEMPORARILY_CLOSED: { label: "Temporarily Closed", tone: "closed" }
};

const SERVICE_LABELS = {
    NORMAL: { label: "Normal", tone: "normal" },
    PARTIALLY_AVAILABLE: { label: "Partially Available", tone: "partial" },
    SERVICE_UNAVAILABLE: { label: "Service Unavailable", tone: "unavailable" },
    NOT_APPLICABLE: { label: "Not Applicable", tone: "na" }
};

const CROWD_LABELS = {
    LOW: { label: "Low", tone: "low" },
    MODERATE: { label: "Moderate", tone: "moderate" },
    HIGH: { label: "High", tone: "high" }
};

function formatRelativeMinutes(diffMinutes) {
    if (diffMinutes < 1) {
        return "Just now";
    }
    if (diffMinutes < 60) {
        if (diffMinutes === 1) {
            return "1 min ago";
        }
        return diffMinutes + " mins ago";
    }

    const hours = Math.floor(diffMinutes / 60);
    if (hours === 1) {
        return "1 hr ago";
    }
    return hours + " hrs ago";
}

window.TIME_TELLER_HELPERS = {
    getStatusMeta: function (status) {
        return STATUS_LABELS[status] || { label: "Unknown", tone: "na" };
    },
    getServiceMeta: function (condition, operatingStatus) {
        if (operatingStatus && operatingStatus !== "OPEN") {
            return SERVICE_LABELS.NOT_APPLICABLE;
        }
        return SERVICE_LABELS[condition] || SERVICE_LABELS.NOT_APPLICABLE;
    },
    getCrowdMeta: function (crowdLevel, operatingStatus) {
        if (!crowdLevel) {
            return null;
        }
        if (operatingStatus && operatingStatus !== "OPEN") {
            return null;
        }
        return CROWD_LABELS[crowdLevel] || null;
    },
    formatConfirmedTime: function (isoString) {
        if (!isoString) {
            return { exact: "Not confirmed yet", relative: "", isStale: true };
        }

        const date = new Date(isoString);
        if (Number.isNaN(date.getTime())) {
            return { exact: "Not confirmed yet", relative: "", isStale: true };
        }

        const diffMs = Date.now() - date.getTime();
        const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));
        const relativeText = formatRelativeMinutes(diffMinutes);

        const exactText = date.toLocaleString([], {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit"
        });

        return {
            exact: exactText,
            relative: relativeText,
            isStale: diffMinutes >= STALE_THRESHOLD_MINUTES
        };
    }
};


// Record one anonymous site visit per browser per IST day (private counter in DB)
const SITE_VISIT_STORAGE_KEY = "time_teller_site_visit_date_v1";

function getTodayDateKeyIST() {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

window.recordSiteVisitOnceToday = async function recordSiteVisitOnceToday() {
    try {
        if (!window.supabaseClient) {
            return;
        }

        const todayKey = getTodayDateKeyIST();
        const lastRecordedDate = window.localStorage.getItem(SITE_VISIT_STORAGE_KEY);
        if (lastRecordedDate === todayKey) {
            return;
        }

        const { error } = await window.supabaseClient.rpc("record_site_visit");
        if (!error) {
            window.localStorage.setItem(SITE_VISIT_STORAGE_KEY, todayKey);
        }
    } catch (error) {
        // Ignore analytics errors so the site always keeps working
    }
};