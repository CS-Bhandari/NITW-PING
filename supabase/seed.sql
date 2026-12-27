-- Seed the 5 pilot NITW campus outlets
INSERT INTO public.outlets (id, name, category, location, image_url, regular_hours, is_active, display_order)
VALUES
    ('mfc', 'Madras Filter Coffee', 'Food & Beverages', 'Campus Food Street', 'assets/outlets/MFC.jpg', '8:00 AM - 9:00 PM', TRUE, 3),
    ('amul', 'AMUL Outlet', 'Dairy & Snacks', 'Campus Food Street', 'assets/outlets/Amul.jpg', '9:00 AM - 9:30 PM', TRUE, 4),
    ('juice-center', 'Juice Center', 'Fresh Juices & Shakes', 'Campus Food Street', 'assets/outlets/JuiceCenter.jpg', '9:30 AM - 9:00 PM', TRUE, 5),
    ('super-market', 'Super Market', 'Daily Needs & Groceries', 'Campus Shopping Complex', 'assets/outlets/Mart.jpg', '8:30 AM - 9:00 PM', TRUE, 1),
    ('library-photocopy', 'Library Photocopy', 'Printing & Stationery', 'Below Central Library', 'assets/outlets/Photocopy.jpg', '9:00 AM - 6:00 PM', TRUE, 2)
ON CONFLICT (id) DO NOTHING;

-- Seed initial live status rows (1:1 with outlets)
INSERT INTO public.outlet_status (outlet_id, operating_status, service_condition, crowd_level, announcement, last_confirmed_at, updated_at)
VALUES
    ('mfc', 'OPEN', 'NORMAL', 'MODERATE', '', NOW() - INTERVAL '8 minutes', NOW()),
    ('amul', 'OPEN', 'NORMAL', 'LOW', '', NOW() - INTERVAL '22 minutes', NOW()),
    ('juice-center', 'ON_BREAK', 'NOT_APPLICABLE', NULL, '', NOW() - INTERVAL '18 minutes', NOW()),
    ('super-market', 'TEMPORARILY_CLOSED', 'NOT_APPLICABLE', NULL, '', NOW() - INTERVAL '195 minutes', NOW()),
    ('library-photocopy', 'CLOSED', 'NOT_APPLICABLE', NULL, '', NOW() - INTERVAL '14 minutes', NOW())
ON CONFLICT (outlet_id) DO NOTHING;