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
        announcement: status ? status.announcement : "",
        lastConfirmedAt: status ? status.last_confirmed_at : null
    };
}

// Fetch all active outlets ordered by display_order
window.fetchAllOutlets = async function fetchAllOutlets() {
    const { data, error } = await window.supabaseClient
        .from("outlets")
        .select(OUTLET_SELECT_QUERY)
        .eq("is_active", true)
        .order("display_order", { ascending: true });

    if (error) {
        throw error;
    }

    return (data || []).map(mapOutletRow);
};

// Fetch a single active outlet by slug id (e.g., "library-photocopy")
window.fetchOutletById = async function fetchOutletById(outletId) {
    if (!outletId) {
        return null;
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
