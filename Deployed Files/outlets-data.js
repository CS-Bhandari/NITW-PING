/**
 * Shared campus outlet catalog and live-status mock data for the frontend prototype.
 * Mirrors the planned Supabase `outlets` + `outlet_status` tables so the UI
 * can later swap this static data layer for live database queries.
 */

// 1. DEMO TIMESTAMP HELPER
function createMinutesAgoIso(minutesAgo) {
    const millisecondsAgo = minutesAgo * 60 * 1000;
    return new Date(Date.now() - millisecondsAgo).toISOString();
}

// 2. SHARED OUTLET LIST (MOCK DATA FOR PROTOTYPE)
window.TIME_TELLER_OUTLETS = [
    {
        id: "mfc",
        name: "Madras Filter Coffee",
        category: "Food & Beverages",
        location: "Campus Food Street",
        image: "assets/outlets/MFC.jpg",
        regularHours: "8:00 AM - 9:00 PM",
        operatingStatus: "OPEN",
        serviceCondition: "NORMAL",
        crowdLevel: "MODERATE",
        announcement: "Hot filter coffee and evening snacks are available.",
        lastConfirmedAt: createMinutesAgoIso(8)
    },
    {
        id: "amul",
        name: "AMUL Outlet",
        category: "Dairy & Snacks",
        location: "Campus Food Street",
        image: "assets/outlets/Amul.jpg",
        regularHours: "9:00 AM - 9:30 PM",
        operatingStatus: "OPEN",
        serviceCondition: "NORMAL",
        crowdLevel: "LOW",
        announcement: "",
        lastConfirmedAt: createMinutesAgoIso(22)
    },
    {
        id: "juice-center",
        name: "Juice Center",
        category: "Fresh Juices & Shakes",
        location: "Campus Food Street",
        image: "assets/outlets/JuiceCenter.jpg",
        regularHours: "9:30 AM - 9:00 PM",
        operatingStatus: "ON_BREAK",
        serviceCondition: "NOT_APPLICABLE",
        crowdLevel: null,
        announcement: "Short afternoon break. Expected to reopen in 20 minutes.",
        lastConfirmedAt: createMinutesAgoIso(18)
    },
    {
        id: "super-market",
        name: "Super Market",
        category: "Daily Needs & Groceries",
        location: "Campus Shopping Complex",
        image: "assets/outlets/Mart.jpg",
        regularHours: "8:30 AM - 9:00 PM",
        operatingStatus: "TEMPORARILY_CLOSED",
        serviceCondition: "NOT_APPLICABLE",
        crowdLevel: null,
        announcement: "Closed temporarily today for stock replenishment.",
        lastConfirmedAt: createMinutesAgoIso(195)
    },
    {
        id: "library-photocopy",
        name: "Library Photocopy",
        category: "Printing & Stationery",
        location: "Below Central Library",
        image: "assets/outlets/Photocopy.jpg",
        regularHours: "9:00 AM - 6:00 PM",
        operatingStatus: "OPEN",
        serviceCondition: "PARTIALLY_AVAILABLE",
        crowdLevel: "HIGH",
        announcement: "Colour printer is currently unavailable; B/W photocopying and spiral binding are working.",
        lastConfirmedAt: createMinutesAgoIso(14)
    }
];

// 3. LOOKUP & LOCAL DEMO SAVE HELPERS
const PROTOTYPE_STORAGE_KEY = "time_teller_prototype_status_v1";

window.getOutletById = function getOutletById(outletId) {
    if (!outletId) {
        return null;
    }

    for (const outlet of window.TIME_TELLER_OUTLETS) {
        if (outlet.id === outletId) {
            return outlet;
        }
    }
    return null;
};

function applySavedOverrides() {
    try {
        const rawText = window.localStorage.getItem(PROTOTYPE_STORAGE_KEY);
        if (!rawText) {
            return;
        }

        const savedByOutletId = JSON.parse(rawText);
        if (!savedByOutletId || typeof savedByOutletId !== "object") {
            return;
        }

        for (const outlet of window.TIME_TELLER_OUTLETS) {
            const savedStatus = savedByOutletId[outlet.id];
            if (savedStatus && typeof savedStatus === "object") {
                Object.assign(outlet, savedStatus);
            }
        }
    } catch (error) {
        // Ignore storage errors (for example, private browsing mode)
    }
}

window.savePrototypeOutletStatus = function savePrototypeOutletStatus(outletId, patch) {
    const targetOutlet = window.getOutletById(outletId);
    if (!targetOutlet || !patch) {
        return null;
    }

    Object.assign(targetOutlet, patch);

    try {
        const rawText = window.localStorage.getItem(PROTOTYPE_STORAGE_KEY);
        let allOverrides = {};
        if (rawText) {
            allOverrides = JSON.parse(rawText);
        }

        allOverrides[outletId] = {
            operatingStatus: targetOutlet.operatingStatus,
            serviceCondition: targetOutlet.serviceCondition,
            crowdLevel: targetOutlet.crowdLevel,
            announcement: targetOutlet.announcement,
            lastConfirmedAt: targetOutlet.lastConfirmedAt
        };
        window.localStorage.setItem(PROTOTYPE_STORAGE_KEY, JSON.stringify(allOverrides));
    } catch (error) {
        // Ignore storage errors
    }

    return targetOutlet;
};

applySavedOverrides();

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
