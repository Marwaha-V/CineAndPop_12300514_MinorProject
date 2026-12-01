import html
import json
import os
import secrets
import shutil
import sqlite3
import time
from datetime import date, timedelta
from functools import wraps

from flask import Flask, Response, jsonify, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

import live_sync

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "cine-and-pop-college-minor-project-secret-2026")
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SEED_DB_PATH = os.path.join(BASE_DIR, "district.db")
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
DB_PATH = "/tmp/district.db" if IS_VERCEL else SEED_DB_PATH

SEAT_ROWS = ["A", "B", "C", "D", "E", "F", "G"]
SEAT_COLS = list(range(1, 13))
VALID_SEATS = {f"{r}{c}" for r in SEAT_ROWS for c in SEAT_COLS}


def ensure_writable_db():
    if IS_VERCEL and not os.path.exists(DB_PATH):
        if os.path.exists(SEED_DB_PATH):
            shutil.copy2(SEED_DB_PATH, DB_PATH)


def get_db():
    ensure_writable_db()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def get_tier_prices(base_price: int) -> dict:
    return {
        "Recliner": base_price + 260,
        "Prime": base_price + 90,
        "Classic": base_price,
    }


def get_seat_tier(seat_id: str) -> str:
    row = seat_id[0]
    if row == "A":
        return "Recliner"
    if row in ("B", "C", "D"):
        return "Prime"
    return "Classic"


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            is_admin INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS movies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            tagline TEXT NOT NULL,
            description TEXT NOT NULL,
            genre TEXT NOT NULL,
            language TEXT NOT NULL,
            formats TEXT NOT NULL,
            duration_mins INTEGER NOT NULL,
            certification TEXT NOT NULL,
            rating REAL NOT NULL DEFAULT 8.5,
            votes TEXT NOT NULL DEFAULT '12.4K',
            cast_names TEXT NOT NULL,
            poster_url TEXT DEFAULT '',
            theme_color TEXT NOT NULL DEFAULT '#8b5cf6',
            trailer_url TEXT DEFAULT '',
            is_featured INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS theaters (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            city TEXT NOT NULL,
            area TEXT NOT NULL,
            amenities TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS shows (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            movie_id INTEGER NOT NULL,
            theater_id INTEGER NOT NULL,
            show_date TEXT NOT NULL,
            show_time TEXT NOT NULL,
            format TEXT NOT NULL,
            screen_name TEXT NOT NULL,
            base_price INTEGER NOT NULL,
            FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
            FOREIGN KEY (theater_id) REFERENCES theaters(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS snacks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT NOT NULL,
            price INTEGER NOT NULL,
            category TEXT NOT NULL,
            emoji TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS promos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL UNIQUE,
            description TEXT NOT NULL,
            discount_type TEXT NOT NULL,
            discount_value INTEGER NOT NULL,
            min_tickets INTEGER NOT NULL DEFAULT 1,
            max_discount INTEGER NOT NULL DEFAULT 500
        );

        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_code TEXT NOT NULL UNIQUE,
            user_id INTEGER NOT NULL,
            show_id INTEGER NOT NULL,
            seats_json TEXT NOT NULL,
            snacks_json TEXT NOT NULL,
            seat_subtotal INTEGER NOT NULL,
            snacks_subtotal INTEGER NOT NULL,
            convenience_fee INTEGER NOT NULL,
            promo_code TEXT DEFAULT '',
            discount_amount INTEGER NOT NULL DEFAULT 0,
            total_amount INTEGER NOT NULL,
            payment_method TEXT NOT NULL,
            payment_gateway_ref TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'CONFIRMED',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (show_id) REFERENCES shows(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS seat_holds (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            show_id INTEGER NOT NULL,
            seat_id TEXT NOT NULL,
            session_token TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            UNIQUE(show_id, seat_id),
            FOREIGN KEY (show_id) REFERENCES shows(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS watch_polls (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            poll_code TEXT NOT NULL UNIQUE,
            city TEXT NOT NULL,
            options_json TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS movie_reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            movie_id INTEGER NOT NULL,
            author_name TEXT NOT NULL,
            verdict TEXT NOT NULL,
            comment TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE
        );
        """
    )

    for col_sql in (
        "ALTER TABLE movies ADD COLUMN trailer_url TEXT DEFAULT ''",
        "ALTER TABLE bookings ADD COLUMN payment_gateway_ref TEXT DEFAULT ''",
        "ALTER TABLE movies ADD COLUMN hype_votes INTEGER NOT NULL DEFAULT 42",
        "ALTER TABLE movies ADD COLUMN verdict_go INTEGER NOT NULL DEFAULT 22",
        "ALTER TABLE movies ADD COLUMN verdict_timepass INTEGER NOT NULL DEFAULT 6",
        "ALTER TABLE movies ADD COLUMN verdict_skip INTEGER NOT NULL DEFAULT 2",
        "ALTER TABLE movies ADD COLUMN theatre_votes INTEGER NOT NULL DEFAULT 24",
        "ALTER TABLE movies ADD COLUMN ott_votes INTEGER NOT NULL DEFAULT 5",
    ):
        try:
            cur.execute(col_sql)
        except sqlite3.OperationalError:
            pass

    # Seed Users (Support both Cine & Pop and legacy addresses)
    if cur.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        cur.execute(
            "INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, ?)",
            ("Aarav Sharma", "demo@cinepop.in", generate_password_hash("demo123"), 0),
        )
        cur.execute(
            "INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, ?)",
            ("Vansh", "admin@cinepop.in", generate_password_hash("admin123"), 1),
        )
        cur.execute(
            "INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, ?)",
            ("Aarav Sharma (Alias)", "demo@district.in", generate_password_hash("demo123"), 0),
        )
        cur.execute(
            "INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, ?)",
            ("Vansh", "admin@district.in", generate_password_hash("admin123"), 1),
        )

    # Seed Movies (Blockbusters + Top Punjabi Cinema)
    if cur.execute("SELECT COUNT(*) FROM movies").fetchone()[0] == 0:
        movies_seed = [
            (
                "Jatt & Juliet 3",
                "FATE BROUGHT THEM BACK TOGETHER",
                "Fate reunites two polar-opposite Punjabi police officers on a chaotic cross-border extradition mission in the UK with hilarious twists.",
                "Romance / Comedy",
                "Punjabi",
                "2D",
                142,
                "U",
                9.4,
                "94.8K",
                "Diljit Dosanjh, Neeru Bajwa, Jasmin Bajwa, Nasir Chinyoti",
                "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?w=600&auto=format&fit=crop&q=80",
                "#f59e0b",
                "https://www.youtube.com/embed/S2G4a7HlT9A",
                1,
            ),
            (
                "Carry On Jatta 3",
                "THE BIGGEST LAUGHTER RIOT IN PUNJAB",
                "When Jass falls in love with Meet, he weaves an intricate web of white lies involving his strict father Advocate Dhillon, unleashing pure comedy.",
                "Comedy / Drama",
                "Punjabi",
                "2D",
                138,
                "U",
                9.2,
                "112.5K",
                "Gippy Grewal, Sonam Bajwa, Binnu Dhillon, Gurpreet Ghuggi, Jaswinder Bhalla",
                "https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=600&auto=format&fit=crop&q=80",
                "#ec4899",
                "https://www.youtube.com/embed/YpXQoBqU7fE",
                1,
            ),
            (
                "Ardaas Sarbat De Bhale Di",
                "A PRAYER FOR ALL HUMANITY",
                "A deeply spiritual journey across sacred gurdwaras of Punjab and Rajasthan uncovers the hidden struggles and healing power of Ardaas for pilgrims.",
                "Drama / Emotional",
                "Punjabi",
                "2D",
                146,
                "U",
                9.5,
                "68.2K",
                "Gippy Grewal, Gurpreet Ghuggi, Jasmin Bhasin, Nirmal Rishi",
                "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=600&auto=format&fit=crop&q=80",
                "#06b6d4",
                "https://www.youtube.com/embed/6Z8Z1f1H0cE",
                1,
            ),
            (
                "Warning 2",
                "RETRIBUTION HAS A NEW FACE",
                "An intense high-stakes gang war erupts across the Malwa badlands as Pamma seeks vengeance against those who betrayed his brotherhood.",
                "Action / Crime",
                "Punjabi",
                "2D,Dolby Atmos",
                134,
                "UA 16+",
                8.9,
                "42.1K",
                "Prince Kanwaljit Singh, Gippy Grewal, Jasmin Bhasin, Rahul Dev",
                "https://images.unsplash.com/photo-1578328819058-b69f3a3b0f6b?w=600&auto=format&fit=crop&q=80",
                "#ef4444",
                "https://www.youtube.com/embed/7V9N3v6Fm1k",
                0,
            ),
            (
                "Neon Horizon: Protocol Zero",
                "THE FUTURE WILL NOT BE DECRYPTED",
                "When a rogue orbital AI hijacks Neo-Mumbai's neural grid, an exiled cyber-detective has 12 hours to infiltrate the sky-vault before total blackout.",
                "Sci-Fi / Action",
                "English",
                "IMAX,4DX,2D",
                148,
                "UA 13+",
                9.2,
                "48.6K",
                "Ryan Gosling, Zendaya, Dev Patel",
                "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80",
                "#7c3aed",
                "https://www.youtube.com/embed/dQw4w9WgXcQ",
                1,
            ),
            (
                "Singham: Echoes of Justice",
                "ONE ROAR SHAKES THE EMPIRE",
                "A fearless special-task officer uncovers a cross-border syndicate operating beneath a tranquil coastal port, sparking an explosive showdown.",
                "Action / Thriller",
                "Hindi",
                "2D,IMAX",
                156,
                "UA 16+",
                8.8,
                "62.1K",
                "Ajay Devgn, Deepika Padukone, Vicky Kaushal",
                "https://images.unsplash.com/photo-1509281373149-e957c6296406?w=600&auto=format&fit=crop&q=80",
                "#ef4444",
                "https://www.youtube.com/embed/dQw4w9WgXcQ",
                1,
            ),
            (
                "Monsoon Letters",
                "SOME STORIES ARE WRITTEN IN RAIN",
                "Two strangers exchanging misplaced vintage postcards across Old Delhi and Kochi discover their lives have been intertwined for decades.",
                "Romance / Drama",
                "Hindi",
                "2D",
                132,
                "U",
                8.9,
                "29.3K",
                "Dulquer Salmaan, Mrunal Thakur, Pankaj Tripathi",
                "https://images.unsplash.com/photo-1518676590629-3dcbd9c5a5c9?w=600&auto=format&fit=crop&q=80",
                "#ec4899",
                "https://www.youtube.com/embed/dQw4w9WgXcQ",
                0,
            ),
            (
                "Kalki: Astraverse Rising",
                "LEGENDS AWAKEN IN CHROME & FIRE",
                "Across the arid wastelands of 2898 AD, a reluctant bounty hunter guards the last spark of ancient cosmic energy against an immortal fortress.",
                "Mythology / Sci-Fi",
                "Telugu",
                "IMAX,4DX,2D",
                168,
                "UA 13+",
                9.1,
                "81.4K",
                "Prabhas, Kamal Haasan, Disha Patani",
                "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80",
                "#f59e0b",
                "https://www.youtube.com/embed/dQw4w9WgXcQ",
                1,
            ),
            (
                "Midnight at Marina",
                "EVERY SHADOW HIDES A WITNESS",
                "During a cyclone blackout in Chennai, a late-night radio host receives a live call from a detective trapped inside an abandoned dockyard.",
                "Mystery / Thriller",
                "Tamil",
                "2D,Dolby Atmos",
                139,
                "UA 16+",
                8.7,
                "21.8K",
                "Vikram, Nayanthara, Fahadh Faasil",
                "https://images.unsplash.com/photo-1478760329108-5c3ed9d495a0?w=600&auto=format&fit=crop&q=80",
                "#06b6d4",
                "https://www.youtube.com/embed/dQw4w9WgXcQ",
                0,
            ),
            (
                "Pixel Odyssey",
                "PRESS START TO SAVE THE UNIVERSE",
                "An imaginative teenager and her grumpy arcade robot get pulled inside a forgotten 8-bit galaxy where every level rewrites reality.",
                "Animation / Adventure",
                "English",
                "2D,4DX",
                114,
                "U",
                8.6,
                "18.5K",
                "Tom Holland, Hailee Steinfeld, Jack Black",
                "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=600&auto=format&fit=crop&q=80",
                "#10b981",
                "https://www.youtube.com/embed/dQw4w9WgXcQ",
                0,
            ),
        ]
        cur.executemany(
            """
            INSERT INTO movies (
                title, tagline, description, genre, language, formats,
                duration_mins, certification, rating, votes, cast_names,
                poster_url, theme_color, trailer_url, is_featured
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            movies_seed,
        )

    # Seed Theaters (Including Iconic Punjab Theaters)
    if cur.execute("SELECT COUNT(*) FROM theaters").fetchone()[0] == 0:
        theaters_seed = [
            # Punjab - Amritsar
            ("PVR: Mall of Amritsar", "Amritsar", "GT Road", "IMAX Laser,Dolby Atmos,Recliner,Gourmet Lounge"),
            ("Cinepolis: Celebration Mall", "Amritsar", "Batala Road", "RealD 3D,Dolby Atmos,M-Ticket"),
            # Punjab - Ludhiana
            ("Wave Cinemas: Westend Mall", "Ludhiana", "Ferozepur Road", "Dolby Atmos,4K Projection,Recliner"),
            ("PVR: Pavilion Mall", "Ludhiana", "Fountain Chowk", "IMAX,4DX,Gourmet F&B"),
            ("Cinepolis: MBD Neopolis", "Ludhiana", "Ferozepur Road", "VIP Lounges,Dolby Atmos,M-Ticket"),
            # Punjab - Jalandhar
            ("PVR: Curo High Street", "Jalandhar", "BMC Chowk / 66 Feet Rd", "4DX,Dolby Atmos,Recliner"),
            ("INOX: Viva City Mall", "Jalandhar", "Rama Mandi", "Dolby Atmos,M-Ticket,Food Court"),
            # Punjab - Mohali & Chandigarh Tricity
            ("INOX: CP67 Mall", "Mohali", "Sector 67", "IMAX Laser,Insignia Luxe,Dolby Atmos"),
            ("PVR: VR Punjab", "Mohali", "Kharar-Mohali Road", "4DX,Gold Class Recliner,Atmos"),
            # Punjab - Bathinda & Patiala
            ("PVR: Mittal City Mall", "Bathinda", "Goniana Road", "Dolby Atmos,Recliner,M-Ticket"),
            ("SRS Cinemas: Omaxe Mall", "Patiala", "Mall Road", "Dolby Atmos,Family Lounges"),
            # Metro Centers
            ("PVR ICON: Phoenix Palladium", "Mumbai", "Lower Parel", "IMAX Laser,Dolby Atmos,Recliner,Gourmet F&B"),
            ("INOX Insignia: Atria Mall", "Mumbai", "Worli", "4DX,Butler Service,M-Ticket"),
            ("PVR Director's Cut: Ambience", "Delhi-NCR", "Vasant Kunj", "IMAX,Recliner,Lounge Dining"),
            ("Cinepolis: DLF CyberHub", "Delhi-NCR", "Gurugram", "4DX,Dolby Atmos,M-Ticket"),
            ("PVR IMAX: Orion Mall", "Bengaluru", "Rajajinagar", "IMAX Laser,4DX,Recliner"),
            ("AMB Cinemas: Gachibowli", "Hyderabad", "Gachibowli", "Laser Projection,Dolby Atmos,Recliner"),
            ("Cinepolis: Seasons Mall", "Pune", "Magarpatta", "IMAX,Dolby Atmos,M-Ticket"),
        ]
        cur.executemany(
            "INSERT INTO theaters (name, city, area, amenities) VALUES (?, ?, ?, ?)",
            theaters_seed,
        )

    # Seed Snacks (with Authentic Punjabi Cinema Snacks)
    if cur.execute("SELECT COUNT(*) FROM snacks").fetchone()[0] == 0:
        snacks_seed = [
            ("Amritsari Samosa & Chutney", "Crispy spiced potato samosas with tangy pudina dip (2 pcs)", 120, "Snacks", "🥟"),
            ("Desi Masala Chai Kulhad", "Freshly brewed aromatic spiced tea in traditional clay cup", 90, "Beverage", "☕"),
            ("Paneer Tikka Kathi Roll", "Smoked tandoori cottage cheese rolled in flaky paratha", 240, "Snacks", "🌯"),
            ("Caramel Popcorn Tub (Large)", "Freshly popped gourmet caramel crunch", 320, "Popcorn", "🍿"),
            ("Salted Popcorn + 2 Pepsi", "Classic theatre duo combo (650ml each)", 450, "Combo", "🥤"),
            ("Loaded Cheese Nachos", "Crispy tortilla chips with jalapeño & warm cheddar", 280, "Snacks", "🧀"),
            ("Cold Coffee & Brownie", "Iced Belgian mocha paired with warm fudge brownie", 340, "Beverage", "🥤"),
        ]
        cur.executemany(
            "INSERT INTO snacks (name, description, price, category, emoji) VALUES (?, ?, ?, ?, ?)",
            snacks_seed,
        )

    # Seed Promos
    if cur.execute("SELECT COUNT(*) FROM promos").fetchone()[0] == 0:
        promos_seed = [
            ("CINEPOP50", "50% Instant Off on Cine & Pop tickets (Max ₹180)", "percent", 50, 1, 180),
            ("PUNJAB100", "Flat ₹100 Off on any Punjab Cinema booking", "flat", 100, 1, 100),
            ("BOGO", "Buy 1 Get 1 Free (Up to ₹350 off on 2+ tickets)", "bogo", 100, 2, 350),
            ("FIRST100", "Flat ₹100 Off on any booking", "flat", 100, 1, 100),
            ("DISTRICT50", "50% Instant Off on tickets (Max ₹180)", "percent", 50, 1, 180),
            ("TRIVIA50", "Flat ₹50 Off for Cine & Pop Trivia Winners", "flat", 50, 1, 50),
        ]
        cur.executemany(
            """
            INSERT INTO promos (code, description, discount_type, discount_value, min_tickets, max_discount)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            promos_seed,
        )

    conn.commit()
    ensure_upcoming_shows(conn)
    conn.close()


def ensure_upcoming_shows(conn):
    """Guarantees live showtimes exist for Today, Tomorrow, and Day After for every movie."""
    today_str = date.today().isoformat()
    all_movies = conn.execute("SELECT id, formats FROM movies").fetchall()
    theaters = conn.execute("SELECT id, city FROM theaters").fetchall()
    if not all_movies or not theaters:
        return

    # Find only movies that currently have 0 upcoming shows
    movies = [
        m for m in all_movies
        if conn.execute(
            "SELECT COUNT(*) FROM shows WHERE movie_id = ? AND show_date >= ?",
            (m["id"], today_str),
        ).fetchone()[0] == 0
    ]
    if not movies:
        return

    dates = [(date.today() + timedelta(days=i)).isoformat() for i in range(3)]
    time_slots = [
        ("10:30 AM", "AUDI 01", 210),
        ("01:45 PM", "IMAX LASER", 280),
        ("05:15 PM", "AUDI 02", 240),
        ("08:30 PM", "4DX LUXE", 310),
        ("10:45 PM", "AUDI 03", 230),
    ]

    show_rows = []
    for d in dates:
        for t in theaters:
            for idx, m in enumerate(movies):
                m_formats = [f.strip() for f in m["formats"].split(",") if f.strip()]
                selected_slots = [
                    time_slots[(idx + 0) % len(time_slots)],
                    time_slots[(idx + 2) % len(time_slots)],
                    time_slots[(idx + 4) % len(time_slots)],
                ]
                for s_idx, (s_time, screen, price) in enumerate(selected_slots):
                    fmt = m_formats[s_idx % len(m_formats)]
                    if fmt == "IMAX":
                        price += 60
                    elif fmt == "4DX":
                        price += 90
                    show_rows.append((m["id"], t["id"], d, s_time, fmt, screen, price))

    conn.executemany(
        """
        INSERT INTO shows (movie_id, theater_id, show_date, show_time, format, screen_name, base_price)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        show_rows,
    )
    conn.commit()

    # Seed realistic pre-booked seats & sample bookings
    booking_count = conn.execute("SELECT COUNT(*) FROM bookings").fetchone()[0]
    if booking_count == 0:
        demo_user = conn.execute("SELECT id FROM users WHERE email IN ('demo@cinepop.in', 'demo@district.in')").fetchone()
        admin_user = conn.execute("SELECT id FROM users WHERE email IN ('admin@cinepop.in', 'admin@district.in')").fetchone()
        sample_shows = conn.execute("SELECT id, base_price FROM shows LIMIT 8").fetchall()

        if demo_user and sample_shows:
            s0 = sample_shows[0]
            tiers = get_tier_prices(s0["base_price"])
            seat_sub = tiers["Prime"] * 2
            conv_fee = round(seat_sub * 0.08)
            conn.execute(
                """
                INSERT INTO bookings (
                    booking_code, user_id, show_id, seats_json, snacks_json,
                    seat_subtotal, snacks_subtotal, convenience_fee, promo_code,
                    discount_amount, total_amount, payment_method, payment_gateway_ref, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "CNP-DEMO99",
                    demo_user["id"],
                    s0["id"],
                    json.dumps(["C5", "C6"]),
                    json.dumps([{"id": 1, "name": "Amritsari Samosa & Chutney", "qty": 1, "price": 120}]),
                    seat_sub,
                    120,
                    conv_fee,
                    "PUNJAB100",
                    100,
                    seat_sub + 120 + conv_fee - 100,
                    "UPI (Cine & Pop Pay)",
                    "pay_cnp_sim_991823",
                    "CONFIRMED",
                ),
            )

        if admin_user:
            preset_seat_groups = [
                ["C4", "C5", "D7", "D8"],
                ["B3", "B4", "E5", "E6", "E7"],
                ["A4", "A5", "C6", "C7"],
                ["D4", "D5", "F6", "F7"],
            ]
            for idx, s in enumerate(sample_shows[:4]):
                seats = preset_seat_groups[idx % len(preset_seat_groups)]
                conn.execute(
                    """
                    INSERT INTO bookings (
                        booking_code, user_id, show_id, seats_json, snacks_json,
                        seat_subtotal, snacks_subtotal, convenience_fee, promo_code,
                        discount_amount, total_amount, payment_method, payment_gateway_ref, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"CNP-SEED{idx + 10}",
                        admin_user["id"],
                        s["id"],
                        json.dumps(seats),
                        json.dumps([]),
                        s["base_price"] * len(seats),
                        0,
                        round(s["base_price"] * len(seats) * 0.08),
                        "",
                        0,
                        round(s["base_price"] * len(seats) * 1.08),
                        "Credit Card (3D Secure)",
                        f"pay_card_sim_{idx + 1042}",
                        "CONFIRMED",
                    ),
                )
        conn.commit()


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Authentication required. Please log in."}), 401
        return f(*args, **kwargs)

    return decorated


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Authentication required."}), 401
        if not session.get("is_admin"):
            return jsonify({"error": "Admin access required."}), 403
        return f(*args, **kwargs)

    return decorated


def calculate_discount(promo_row, seat_prices: list) -> tuple:
    """Returns (discount_amount, message) or (0, error_message)."""
    if not promo_row:
        return 0, "Invalid promo code."

    ticket_count = len(seat_prices)
    seat_subtotal = sum(seat_prices)
    if ticket_count < promo_row["min_tickets"]:
        return 0, f"Code {promo_row['code']} requires at least {promo_row['min_tickets']} tickets."

    dtype = (promo_row["discount_type"] or "").lower()
    dval = promo_row["discount_value"]
    max_d = promo_row["max_discount"]

    if dtype == "bogo":
        discount = min(min(seat_prices), max_d)
    elif dtype == "percent":
        discount = min(round(seat_subtotal * (dval / 100.0)), max_d)
    elif dtype == "flat":
        discount = min(dval, seat_subtotal, max_d)
    else:
        discount = 0

    return discount, f"Promo {promo_row['code']} applied! You saved ₹{discount}."


# -------------------- ROUTES --------------------


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/poster/<int:movie_id>.svg")
def movie_poster_svg(movie_id):
    conn = get_db()
    movie = conn.execute("SELECT * FROM movies WHERE id = ?", (movie_id,)).fetchone()
    conn.close()
    if not movie:
        return Response("Not found", status=404)

    title = movie["title"]
    words = title.split()
    line1, line2 = "", ""
    for w in words:
        if len(line1 + " " + w) <= 16:
            line1 = (line1 + " " + w).strip()
        else:
            line2 = (line2 + " " + w).strip()

    color = movie["theme_color"] or "#8b5cf6"
    safe_l1 = html.escape(line1)
    safe_l2 = html.escape(line2)
    safe_tag = html.escape(movie["tagline"][:38])
    safe_genre = html.escape(movie["genre"].upper())
    safe_lang = html.escape(movie["language"].upper())
    safe_cert = html.escape(movie["certification"])

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560" width="400" height="560">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#0b0b12"/>
          <stop offset="55%" stop-color="{color}" stop-opacity="0.38"/>
          <stop offset="100%" stop-color="#07070b"/>
        </linearGradient>
        <radialGradient id="orb" cx="50%" cy="35%" r="55%">
          <stop offset="0%" stop-color="{color}" stop-opacity="0.75"/>
          <stop offset="100%" stop-color="{color}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="400" height="560" fill="url(#bg)"/>
      <circle cx="200" cy="190" r="170" fill="url(#orb)"/>
      <circle cx="200" cy="190" r="95" fill="none" stroke="{color}" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="8 6"/>
      <circle cx="200" cy="190" r="62" fill="none" stroke="#ffffff" stroke-opacity="0.2" stroke-width="1.5"/>
      <polygon points="186,162 228,190 186,218" fill="#ffffff" fill-opacity="0.88"/>
      <rect x="24" y="24" width="90" height="28" rx="14" fill="#000000" fill-opacity="0.55" stroke="#ffffff" stroke-opacity="0.25"/>
      <text x="69" y="42" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">{safe_lang}</text>
      <rect x="314" y="24" width="62" height="28" rx="14" fill="{color}" fill-opacity="0.85"/>
      <text x="345" y="42" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle">{safe_cert}</text>
      <text x="200" y="345" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="2.5" fill="{color}" text-anchor="middle">{safe_genre}</text>
      <text x="200" y="400" font-family="system-ui, -apple-system, sans-serif" font-size="28" font-weight="800" fill="#ffffff" text-anchor="middle">{safe_l1}</text>
      <text x="200" y="436" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="800" fill="#e5e7eb" text-anchor="middle">{safe_l2}</text>
      <line x1="80" y1="464" x2="320" y2="464" stroke="#ffffff" stroke-opacity="0.2"/>
      <text x="200" y="492" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="600" letter-spacing="1.5" fill="#9ca3af" text-anchor="middle">{safe_tag}</text>
      <text x="200" y="532" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="3" fill="#ffffff" fill-opacity="0.45" text-anchor="middle">CINE &amp; POP CINEMAS</text>
    </svg>"""
    return Response(svg, mimetype="image/svg+xml")


# -------------------- AUTH APIs --------------------


@app.route("/api/me")
def api_me():
    if "user_id" not in session:
        return jsonify({"user": None})
    return jsonify(
        {
            "user": {
                "id": session["user_id"],
                "name": session["user_name"],
                "email": session["user_email"],
                "is_admin": bool(session.get("is_admin")),
            }
        }
    )


@app.route("/api/register", methods=["POST"])
def api_register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if len(name) < 2:
        return jsonify({"error": "Please enter your full name."}), 400
    if "@" not in email or "." not in email:
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters."}), 400

    conn = get_db()
    existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
    if existing:
        conn.close()
        return jsonify({"error": "An account with this email already exists."}), 409

    pw_hash = generate_password_hash(password)
    cur = conn.execute(
        "INSERT INTO users (name, email, password_hash, is_admin) VALUES (?, ?, ?, 0)",
        (name, email, pw_hash),
    )
    conn.commit()
    user_id = cur.lastrowid
    conn.close()

    session["user_id"] = user_id
    session["user_name"] = name
    session["user_email"] = email
    session["is_admin"] = 0

    return jsonify(
        {"user": {"id": user_id, "name": name, "email": email, "is_admin": False}}
    ), 201


@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    conn.close()

    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid email or password."}), 401

    session["user_id"] = user["id"]
    session["user_name"] = user["name"]
    session["user_email"] = user["email"]
    session["is_admin"] = user["is_admin"]

    return jsonify(
        {
            "user": {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "is_admin": bool(user["is_admin"]),
            }
        }
    )


@app.route("/api/logout", methods=["POST"])
def api_logout():
    session.clear()
    return jsonify({"ok": True})


# -------------------- MOVIES & SHOWS APIs --------------------


@app.route("/api/cities")
def api_cities():
    conn = get_db()
    rows = conn.execute("SELECT DISTINCT city FROM theaters ORDER BY city").fetchall()
    conn.close()
    return jsonify({"cities": [r["city"] for r in rows]})


@app.route("/api/theaters/discover", methods=["POST"])
def api_discover_city_theaters():
    """Discover real cinemas for any selected city via OpenStreetMap and schedule live shows."""
    data = request.get_json(silent=True) or {}
    city = (data.get("city") or "").strip()
    if not city or city == "All Cities":
        return jsonify({"city": city, "added_theaters": 0})

    conn = get_db()
    added = 0
    for cin in live_sync.fetch_city_cinemas_osm(city, limit=6):
        exists = conn.execute(
            "SELECT id FROM theaters WHERE lower(name) = lower(?) AND lower(city) = lower(?)",
            (cin["name"], city),
        ).fetchone()
        if not exists:
            conn.execute(
                "INSERT INTO theaters (name, city, area, amenities) VALUES (?, ?, ?, ?)",
                (cin["name"], city, cin["area"], cin["amenities"]),
            )
            added += 1

    if added > 0:
        conn.commit()
        ensure_upcoming_shows(conn)
    conn.close()
    return jsonify({"city": city, "added_theaters": added})


@app.route("/api/movies")
def api_movies():
    city = (request.args.get("city") or "").strip()
    search = (request.args.get("search") or "").strip().lower()
    language = (request.args.get("language") or "").strip()
    fmt = (request.args.get("format") or "").strip()
    genre = (request.args.get("genre") or "").strip()

    conn = get_db()
    ensure_upcoming_shows(conn)
    today_str = date.today().isoformat()

    if city and city != "All Cities":
        movies = conn.execute(
            """
            SELECT DISTINCT m.*
            FROM movies m
            JOIN shows s ON s.movie_id = m.id
            JOIN theaters t ON t.id = s.theater_id
            WHERE t.city = ? AND s.show_date >= ?
            ORDER BY m.is_featured DESC, m.rating DESC
            """,
            (city, today_str),
        ).fetchall()
    else:
        movies = conn.execute(
            "SELECT * FROM movies ORDER BY is_featured DESC, rating DESC"
        ).fetchall()

    all_movies = conn.execute("SELECT language, formats, genre FROM movies").fetchall()
    conn.close()

    languages = sorted({m["language"] for m in all_movies})
    formats = sorted({f.strip() for m in all_movies for f in m["formats"].split(",") if f.strip()})
    genres = sorted({g.strip() for m in all_movies for g in m["genre"].split("/") if g.strip()})

    result = []
    for m in movies:
        if search and not (
            search in m["title"].lower()
            or search in m["genre"].lower()
            or search in m["cast_names"].lower()
            or search in m["language"].lower()
        ):
            continue
        if language and language != "All" and m["language"] != language:
            continue
        if fmt and fmt != "All" and fmt not in [x.strip() for x in m["formats"].split(",")]:
            continue
        if genre and genre != "All" and genre.lower() not in m["genre"].lower():
            continue

        item = dict(m)
        item["poster"] = m["poster_url"].strip() or f"/api/poster/{m['id']}.svg"
        item["formats_list"] = [x.strip() for x in m["formats"].split(",") if x.strip()]
        result.append(item)

    return jsonify(
        {
            "movies": result,
            "filters": {
                "languages": languages,
                "formats": formats,
                "genres": genres,
            },
        }
    )


@app.route("/api/movies/<int:movie_id>")
def api_movie_detail(movie_id):
    city = (request.args.get("city") or "").strip()
    today_str = date.today().isoformat()

    conn = get_db()
    ensure_upcoming_shows(conn)
    movie = conn.execute("SELECT * FROM movies WHERE id = ?", (movie_id,)).fetchone()
    if not movie:
        conn.close()
        return jsonify({"error": "Movie not found."}), 404

    query = """
        SELECT s.*, t.name AS theater_name, t.city, t.area, t.amenities
        FROM shows s
        JOIN theaters t ON t.id = s.theater_id
        WHERE s.movie_id = ? AND s.show_date >= ?
    """
    params = [movie_id, today_str]
    if city and city != "All Cities":
        query += " AND t.city = ?"
        params.append(city)
    query += " ORDER BY s.show_date ASC, t.name ASC, s.id ASC"

    shows = conn.execute(query, params).fetchall()
    now_ts = int(time.time())
    conn.execute("DELETE FROM seat_holds WHERE expires_at < ?", (now_ts,))

    enriched_shows = []
    total_capacity = len(VALID_SEATS)
    for s in shows:
        sd = dict(s)
        b_rows = conn.execute(
            "SELECT seats_json FROM bookings WHERE show_id = ? AND status = 'CONFIRMED'",
            (s["id"],),
        ).fetchall()
        occupied = set()
        for br in b_rows:
            try:
                occupied.update(json.loads(br["seats_json"]))
            except Exception:
                pass
        h_rows = conn.execute(
            "SELECT seat_id FROM seat_holds WHERE show_id = ? AND expires_at >= ?",
            (s["id"], now_ts),
        ).fetchall()
        for hr in h_rows:
            occupied.add(hr["seat_id"])
        occ_pct = min(100, round((len(occupied) / total_capacity) * 100))
        sd["occupancy_pct"] = occ_pct
        sd["available_seats"] = max(0, total_capacity - len(occupied))
        if occ_pct >= 75:
            sd["crowd_status"] = "Almost Full"
        elif occ_pct >= 35:
            sd["crowd_status"] = "Filling Fast"
        else:
            sd["crowd_status"] = "Available"
        enriched_shows.append(sd)

    conn.commit()
    conn.close()

    movie_dict = dict(movie)
    movie_dict["poster"] = movie["poster_url"].strip() or f"/api/poster/{movie['id']}.svg"
    movie_dict["formats_list"] = [x.strip() for x in movie["formats"].split(",") if x.strip()]

    return jsonify({"movie": movie_dict, "shows": enriched_shows})


@app.route("/api/movies/recommend")
def api_recommend_movies():
    mood = (request.args.get("mood") or "all").strip().lower()
    mood_keywords = {
        "action": ["action", "thriller", "war", "justice", "warning", "singham", "sci-fi"],
        "comedy": ["comedy", "punjabi", "jatt", "jatta", "fun", "adventure"],
        "romance": ["romance", "drama", "monsoon", "letters", "love"],
        "scifi": ["sci-fi", "horizon", "kalki", "pixel", "cyber", "ai", "3d", "imax"],
        "family": ["family", "drama", "ardaas", "animation", "u", "pixel"],
    }
    terms = mood_keywords.get(mood, [])
    conn = get_db()
    rows = conn.execute("SELECT * FROM movies ORDER BY rating DESC").fetchall()
    conn.close()

    scored = []
    for r in rows:
        md = dict(r)
        haystack = f"{r['title']} {r['genre']} {r['language']} {r['description']} {r['tagline']}".lower()
        base_score = float(r["rating"]) * 8.0
        hits = sum(1 for t in terms if t in haystack) if terms else 1
        match_pct = min(99, max(68, round(base_score + hits * 11)))
        md["match_score"] = match_pct
        md["poster"] = r["poster_url"].strip() or f"/api/poster/{r['id']}.svg"
        md["formats_list"] = [x.strip() for x in r["formats"].split(",") if x.strip()]
        scored.append(md)

    scored.sort(key=lambda x: (x["match_score"], x["rating"]), reverse=True)
    return jsonify({"mood": mood, "movies": scored})


@app.route("/api/movies/<int:movie_id>/hype", methods=["POST"])
def api_movie_hype(movie_id):
    conn = get_db()
    movie = conn.execute("SELECT id, hype_votes FROM movies WHERE id = ?", (movie_id,)).fetchone()
    if not movie:
        conn.close()
        return jsonify({"error": "Movie not found."}), 404
    new_votes = (movie["hype_votes"] or 0) + 1
    conn.execute("UPDATE movies SET hype_votes = ? WHERE id = ?", (new_votes, movie_id))
    conn.commit()
    conn.close()
    return jsonify({"id": movie_id, "hype_votes": new_votes})


@app.route("/api/movies/<int:movie_id>/verdict", methods=["POST"])
def api_movie_verdict(movie_id):
    """MocTale-inspired Go For It / Timepass / Skip + Theatre Worthy vs Wait for OTT voting."""
    data = request.get_json(silent=True) or {}
    verdict = (data.get("verdict") or "").strip().lower()
    watch_mode = (data.get("watch_mode") or "").strip().lower()

    conn = get_db()
    m = conn.execute("SELECT * FROM movies WHERE id = ?", (movie_id,)).fetchone()
    if not m:
        conn.close()
        return jsonify({"error": "Movie not found."}), 404

    v_go = m["verdict_go"]
    v_tp = m["verdict_timepass"]
    v_sk = m["verdict_skip"]
    t_votes = m["theatre_votes"]
    o_votes = m["ott_votes"]

    if verdict == "go":
        v_go += 1
    elif verdict == "timepass":
        v_tp += 1
    elif verdict == "skip":
        v_sk += 1

    if watch_mode == "theatre":
        t_votes += 1
    elif watch_mode == "ott":
        o_votes += 1

    conn.execute(
        "UPDATE movies SET verdict_go=?, verdict_timepass=?, verdict_skip=?, theatre_votes=?, ott_votes=? WHERE id=?",
        (v_go, v_tp, v_sk, t_votes, o_votes, movie_id),
    )
    conn.commit()
    conn.close()
    return jsonify({
        "id": movie_id,
        "verdict_go": v_go,
        "verdict_timepass": v_tp,
        "verdict_skip": v_sk,
        "theatre_votes": t_votes,
        "ott_votes": o_votes,
    })


@app.route("/api/movies/<int:movie_id>/reviews", methods=["GET", "POST"])
def api_movie_reviews(movie_id):
    conn = get_db()
    m = conn.execute("SELECT id, title FROM movies WHERE id = ?", (movie_id,)).fetchone()
    if not m:
        conn.close()
        return jsonify({"error": "Movie not found."}), 404

    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        author = (data.get("author_name") or session.get("user_name") or "Cinema Fan").strip()[:40]
        verdict = (data.get("verdict") or "Go For It").strip()
        comment = (data.get("comment") or "").strip()[:160]
        if not comment:
            conn.close()
            return jsonify({"error": "Please write a quick 1-line reaction."}), 400
        conn.execute(
            "INSERT INTO movie_reviews (movie_id, author_name, verdict, comment) VALUES (?, ?, ?, ?)",
            (movie_id, author, verdict, comment),
        )
        conn.commit()

    rows = conn.execute(
        "SELECT id, author_name, verdict, comment, created_at FROM movie_reviews WHERE movie_id = ? ORDER BY id DESC LIMIT 20",
        (movie_id,),
    ).fetchall()
    if not rows:
        samples = [
            ("Rohan S.", "Go For It", f"Big-screen sound & pacing on {m['title']} is genuinely worth the ticket!"),
            ("Simran K.", "Timepass", "Fun weekend watch with friends and popcorn, zero boredom."),
        ]
        for a, v, c_txt in samples:
            conn.execute(
                "INSERT INTO movie_reviews (movie_id, author_name, verdict, comment) VALUES (?, ?, ?, ?)",
                (movie_id, a, v, c_txt),
            )
        conn.commit()
        rows = conn.execute(
            "SELECT id, author_name, verdict, comment, created_at FROM movie_reviews WHERE movie_id = ? ORDER BY id DESC LIMIT 20",
            (movie_id,),
        ).fetchall()

    conn.close()
    return jsonify({"reviews": [dict(r) for r in rows]})


@app.route("/api/movies/<int:movie_id>/trailer")
def api_movie_trailer(movie_id):
    """Fetch & cache real TMDB YouTube trailer URL on demand for any movie."""
    conn = get_db()
    m = conn.execute("SELECT id, title, trailer_url FROM movies WHERE id = ?", (movie_id,)).fetchone()
    if not m:
        conn.close()
        return jsonify({"error": "Movie not found."}), 404

    cached = (m["trailer_url"] or "").strip()
    if cached and "dQw4w9WgXcQ" not in cached:
        conn.close()
        return jsonify({"trailer_url": cached, "title": m["title"]})

    info = live_sync.fetch_tmdb_movie_details(m["title"])
    t_url = (info.get("trailer_url") or "").strip()
    if t_url:
        conn.execute("UPDATE movies SET trailer_url = ? WHERE id = ?", (t_url, movie_id))
        conn.commit()
    else:
        import urllib.parse
        q = urllib.parse.quote(f"{m['title']} official trailer")
        t_url = f"https://www.youtube.com/embed?listType=search&list={q}"
    conn.close()
    return jsonify({"trailer_url": t_url, "title": m["title"]})


@app.route("/api/timeline")
def api_tonight_timeline():
    """Time-first Tonight Near Me timeline returning today's shows ordered by showtime."""
    city = (request.args.get("city") or "").strip()
    today_str = date.today().isoformat()
    conn = get_db()
    ensure_upcoming_shows(conn)

    query = """
        SELECT s.id, s.show_time, s.format, s.screen_name, s.base_price,
               m.id AS movie_id, m.title AS movie_title, m.language, m.rating, m.poster_url,
               t.name AS theater_name, t.city, t.area
        FROM shows s
        JOIN movies m ON m.id = s.movie_id
        JOIN theaters t ON t.id = s.theater_id
        WHERE s.show_date = ?
    """
    params = [today_str]
    if city and city != "All Cities":
        query += " AND t.city = ?"
        params.append(city)
    query += " ORDER BY s.id ASC LIMIT 60"

    rows = conn.execute(query, params).fetchall()
    conn.close()

    slot_order = {"10:30 AM": 1, "01:45 PM": 2, "05:15 PM": 3, "08:30 PM": 4, "10:45 PM": 5}
    shows = []
    for r in rows:
        d = dict(r)
        d["poster"] = (r["poster_url"] or "").strip() or f"/api/poster/{r['movie_id']}.svg"
        d["slot_rank"] = slot_order.get(r["show_time"], 9)
        shows.append(d)
    shows.sort(key=lambda x: (x["slot_rank"], x["movie_title"]))
    return jsonify({"date": today_str, "city": city or "All Cities", "shows": shows})


@app.route("/api/polls", methods=["POST"])
def api_create_poll():
    data = request.get_json(silent=True) or {}
    movie_ids = [int(x) for x in (data.get("movie_ids") or [])][:4]
    city = (data.get("city") or "All Cities").strip()
    if len(movie_ids) < 2:
        return jsonify({"error": "Select at least 2 movies for a Watch-Party Poll."}), 400

    conn = get_db()
    placeholders = ",".join("?" for _ in movie_ids)
    rows = conn.execute(
        f"SELECT id, title, language, rating, poster_url FROM movies WHERE id IN ({placeholders})",
        tuple(movie_ids),
    ).fetchall()
    if len(rows) < 2:
        conn.close()
        return jsonify({"error": "Could not find selected movies."}), 404

    options = [
        {
            "movie_id": r["id"],
            "title": r["title"],
            "language": r["language"],
            "rating": r["rating"],
            "poster": (r["poster_url"] or "").strip() or f"/api/poster/{r['id']}.svg",
            "votes": 0,
        }
        for r in rows
    ]
    poll_code = f"WP-{secrets.token_hex(3).upper()}"
    conn.execute(
        "INSERT INTO watch_polls (poll_code, city, options_json) VALUES (?, ?, ?)",
        (poll_code, city, json.dumps(options)),
    )
    conn.commit()
    conn.close()
    return jsonify({"poll_code": poll_code, "city": city, "options": options}), 201


@app.route("/api/polls/<poll_code>")
def api_get_poll(poll_code):
    conn = get_db()
    row = conn.execute("SELECT * FROM watch_polls WHERE poll_code = ?", (poll_code.upper(),)).fetchone()
    conn.close()
    if not row:
        return jsonify({"error": "Poll not found."}), 404
    return jsonify({
        "poll_code": row["poll_code"],
        "city": row["city"],
        "options": json.loads(row["options_json"]),
    })


@app.route("/api/polls/<poll_code>/vote", methods=["POST"])
def api_vote_poll(poll_code):
    data = request.get_json(silent=True) or {}
    movie_id = int(data.get("movie_id") or 0)
    conn = get_db()
    row = conn.execute("SELECT * FROM watch_polls WHERE poll_code = ?", (poll_code.upper(),)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "Poll not found."}), 404
    options = json.loads(row["options_json"])
    found = False
    for opt in options:
        if opt["movie_id"] == movie_id:
            opt["votes"] = int(opt.get("votes", 0)) + 1
            found = True
    if not found:
        conn.close()
        return jsonify({"error": "Invalid movie option."}), 400
    conn.execute("UPDATE watch_polls SET options_json = ? WHERE poll_code = ?", (json.dumps(options), row["poll_code"]))
    conn.commit()
    conn.close()
    return jsonify({"poll_code": row["poll_code"], "city": row["city"], "options": options})


@app.route("/api/shows/<int:show_id>/seats")
def api_show_seats(show_id):
    token = (request.args.get("token") or "").strip()
    now_ts = int(time.time())
    conn = get_db()
    conn.execute("DELETE FROM seat_holds WHERE expires_at < ?", (now_ts,))
    conn.commit()

    show = conn.execute(
        """
        SELECT s.*, m.title AS movie_title, m.certification, m.language, m.duration_mins,
               t.name AS theater_name, t.city, t.area
        FROM shows s
        JOIN movies m ON m.id = s.movie_id
        JOIN theaters t ON t.id = s.theater_id
        WHERE s.id = ?
        """,
        (show_id,),
    ).fetchone()

    if not show:
        conn.close()
        return jsonify({"error": "Show not found."}), 404

    booked_rows = conn.execute(
        "SELECT seats_json FROM bookings WHERE show_id = ? AND status = 'CONFIRMED'",
        (show_id,),
    ).fetchall()
    hold_rows = conn.execute(
        "SELECT seat_id, session_token, expires_at FROM seat_holds WHERE show_id = ? AND expires_at >= ?",
        (show_id, now_ts),
    ).fetchall()
    conn.close()

    booked_seats = []
    for row in booked_rows:
        try:
            booked_seats.extend(json.loads(row["seats_json"]))
        except Exception:
            pass

    held_by_others = []
    my_hold_expires = None
    for hr in hold_rows:
        if token and hr["session_token"] == token:
            my_hold_expires = hr["expires_at"]
        else:
            held_by_others.append(hr["seat_id"])

    return jsonify(
        {
            "show": dict(show),
            "tiers": get_tier_prices(show["base_price"]),
            "rows": SEAT_ROWS,
            "cols": SEAT_COLS,
            "booked_seats": sorted(set(booked_seats)),
            "held_seats": sorted(set(held_by_others)),
            "my_hold_expires_at": my_hold_expires,
        }
    )


@app.route("/api/shows/<int:show_id>/hold", methods=["POST"])
def api_hold_seats(show_id):
    data = request.get_json(silent=True) or {}
    seats = [s for s in (data.get("seats") or []) if s in VALID_SEATS]
    token = (data.get("session_token") or "").strip()
    if not token:
        return jsonify({"error": "Missing session token."}), 400

    now_ts = int(time.time())
    expires_at = now_ts + 300  # 5-minute live seat hold
    conn = get_db()
    conn.execute("DELETE FROM seat_holds WHERE expires_at < ?", (now_ts,))
    conn.execute("DELETE FROM seat_holds WHERE show_id = ? AND session_token = ?", (show_id, token))

    # Verify none are already booked or held by others
    booked_rows = conn.execute(
        "SELECT seats_json FROM bookings WHERE show_id = ? AND status = 'CONFIRMED'",
        (show_id,),
    ).fetchall()
    already_booked = set()
    for br in booked_rows:
        try:
            already_booked.update(json.loads(br["seats_json"]))
        except Exception:
            pass

    other_holds = {
        r["seat_id"]
        for r in conn.execute(
            "SELECT seat_id FROM seat_holds WHERE show_id = ? AND session_token != ? AND expires_at >= ?",
            (show_id, token, now_ts),
        ).fetchall()
    }

    conflicts = [s for s in seats if s in already_booked or s in other_holds]
    if conflicts:
        conn.commit()
        conn.close()
        return jsonify({"error": f"Seats {', '.join(conflicts)} are no longer available."}), 409

    for s in seats:
        conn.execute(
            "INSERT OR REPLACE INTO seat_holds (show_id, seat_id, session_token, expires_at) VALUES (?, ?, ?, ?)",
            (show_id, s, token, expires_at),
        )
    conn.commit()
    conn.close()
    return jsonify({"held": seats, "expires_at": expires_at, "ttl_seconds": 300})


@app.route("/api/shows/<int:show_id>/release", methods=["POST"])
def api_release_seats(show_id):
    data = request.get_json(silent=True) or {}
    token = (data.get("session_token") or "").strip()
    if token:
        conn = get_db()
        conn.execute("DELETE FROM seat_holds WHERE show_id = ? AND session_token = ?", (show_id, token))
        conn.commit()
        conn.close()
    return jsonify({"released": True})


@app.route("/api/snacks")
def api_snacks():
    conn = get_db()
    snacks = conn.execute("SELECT * FROM snacks ORDER BY id").fetchall()
    conn.close()
    return jsonify({"snacks": [dict(s) for s in snacks]})


@app.route("/api/promos")
def api_promos():
    conn = get_db()
    promos = conn.execute("SELECT code, description, min_tickets FROM promos").fetchall()
    conn.close()
    return jsonify({"promos": [dict(p) for p in promos]})


@app.route("/api/promos/validate", methods=["POST"])
def api_validate_promo():
    data = request.get_json(silent=True) or {}
    code = (data.get("code") or "").strip().upper()
    show_id = data.get("show_id")
    seats = data.get("seats") or []

    if not code:
        return jsonify({"valid": False, "error": "Please enter a promo code."}), 400
    if not seats:
        return jsonify({"valid": False, "error": "Select seats first."}), 400

    conn = get_db()
    show = conn.execute("SELECT base_price FROM shows WHERE id = ?", (show_id,)).fetchone()
    promo = conn.execute("SELECT * FROM promos WHERE code = ?", (code,)).fetchone()
    conn.close()

    if not show:
        return jsonify({"valid": False, "error": "Invalid show."}), 404
    if not promo:
        return jsonify({"valid": False, "error": f"Promo code '{code}' is not valid."}), 404

    tiers = get_tier_prices(show["base_price"])
    seat_prices = [tiers[get_seat_tier(s)] for s in seats if s in VALID_SEATS]
    discount, msg = calculate_discount(promo, seat_prices)

    if discount == 0:
        return jsonify({"valid": False, "error": msg}), 400

    return jsonify(
        {
            "valid": True,
            "code": promo["code"],
            "discount_amount": discount,
            "message": msg,
        }
    )


# -------------------- BOOKINGS APIs --------------------


@app.route("/api/bookings", methods=["GET"])
@login_required
def api_get_bookings():
    conn = get_db()
    rows = conn.execute(
        """
        SELECT b.*, s.show_date, s.show_time, s.format, s.screen_name,
               m.id AS movie_id, m.title AS movie_title, m.language, m.certification, m.poster_url,
               t.name AS theater_name, t.city, t.area
        FROM bookings b
        JOIN shows s ON s.id = b.show_id
        JOIN movies m ON m.id = s.movie_id
        JOIN theaters t ON t.id = s.theater_id
        WHERE b.user_id = ?
        ORDER BY b.id DESC
        """,
        (session["user_id"],),
    ).fetchall()
    conn.close()

    bookings = []
    for r in rows:
        item = dict(r)
        item["seats"] = json.loads(r["seats_json"])
        item["snacks"] = json.loads(r["snacks_json"])
        item["poster"] = r["poster_url"].strip() or f"/api/poster/{r['movie_id']}.svg"
        bookings.append(item)

    return jsonify({"bookings": bookings})


@app.route("/api/bookings", methods=["POST"])
@login_required
def api_create_booking():
    data = request.get_json(silent=True) or {}
    show_id = data.get("show_id")
    seats = data.get("seats") or []
    snacks_input = data.get("snacks") or []
    promo_code = (data.get("promo_code") or "").strip().upper()
    payment_method = (data.get("payment_method") or "UPI (Cine & Pop Pay)").strip()
    payment_gateway_ref = (data.get("payment_gateway_ref") or f"cnp_sim_{secrets.token_hex(4)}").strip()

    if not show_id or not isinstance(seats, list) or len(seats) == 0:
        return jsonify({"error": "Please select at least 1 seat."}), 400
    if len(seats) > 8:
        return jsonify({"error": "Maximum 8 seats allowed per booking."}), 400

    clean_seats = []
    for s in seats:
        s_up = str(s).strip().upper()
        if s_up not in VALID_SEATS:
            return jsonify({"error": f"Invalid seat selection: {s}"}), 400
        if s_up not in clean_seats:
            clean_seats.append(s_up)

    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        show = conn.execute(
            """
            SELECT s.*, m.id AS movie_id, m.title AS movie_title, m.language, m.certification, m.poster_url,
                   t.name AS theater_name, t.city, t.area
            FROM shows s
            JOIN movies m ON m.id = s.movie_id
            JOIN theaters t ON t.id = s.theater_id
            WHERE s.id = ?
            """,
            (show_id,),
        ).fetchone()

        if not show:
            conn.rollback()
            return jsonify({"error": "Selected show no longer exists."}), 404

        # Check double-booking
        existing_bookings = conn.execute(
            "SELECT seats_json FROM bookings WHERE show_id = ? AND status = 'CONFIRMED'",
            (show_id,),
        ).fetchall()
        already_booked = set()
        for row in existing_bookings:
            already_booked.update(json.loads(row["seats_json"]))

        conflict = [s for s in clean_seats if s in already_booked]
        if conflict:
            conn.rollback()
            return jsonify(
                {"error": f"Seats {', '.join(conflict)} were just booked by someone else!"}
            ), 409

        # Calculate Seat Subtotal
        tiers = get_tier_prices(show["base_price"])
        seat_prices = [tiers[get_seat_tier(s)] for s in clean_seats]
        seat_subtotal = sum(seat_prices)

        # Calculate Snacks Subtotal
        snacks_items = []
        snacks_subtotal = 0
        for sn in snacks_input:
            sn_id = sn.get("id")
            qty = int(sn.get("qty") or 0)
            if qty <= 0:
                continue
            db_snack = conn.execute("SELECT * FROM snacks WHERE id = ?", (sn_id,)).fetchone()
            if db_snack:
                snacks_items.append(
                    {
                        "id": db_snack["id"],
                        "name": db_snack["name"],
                        "qty": qty,
                        "price": db_snack["price"],
                    }
                )
                snacks_subtotal += db_snack["price"] * qty

        convenience_fee = 0  # Zero convenience fee transparency promise

        # Apply Promo
        discount_amount = 0
        applied_code = ""
        if promo_code:
            promo = conn.execute("SELECT * FROM promos WHERE code = ?", (promo_code,)).fetchone()
            if promo:
                d_amt, _ = calculate_discount(promo, seat_prices)
                if d_amt > 0:
                    discount_amount = d_amt
                    applied_code = promo["code"]

        total_amount = max(0, seat_subtotal + snacks_subtotal + convenience_fee - discount_amount)
        booking_code = f"CNP-{secrets.token_hex(3).upper()}"

        cur = conn.execute(
            """
            INSERT INTO bookings (
                booking_code, user_id, show_id, seats_json, snacks_json,
                seat_subtotal, snacks_subtotal, convenience_fee, promo_code,
                discount_amount, total_amount, payment_method, payment_gateway_ref, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED')
            """,
            (
                booking_code,
                session["user_id"],
                show_id,
                json.dumps(clean_seats),
                json.dumps(snacks_items),
                seat_subtotal,
                snacks_subtotal,
                convenience_fee,
                applied_code,
                discount_amount,
                total_amount,
                payment_method,
                payment_gateway_ref,
            ),
        )
        booking_id = cur.lastrowid
        for cs in clean_seats:
            conn.execute("DELETE FROM seat_holds WHERE show_id = ? AND seat_id = ?", (show_id, cs))
        conn.commit()

        booking_row = conn.execute(
            """
            SELECT b.*, s.show_date, s.show_time, s.format, s.screen_name,
                   m.id AS movie_id, m.title AS movie_title, m.language, m.certification, m.poster_url,
                   t.name AS theater_name, t.city, t.area
            FROM bookings b
            JOIN shows s ON s.id = b.show_id
            JOIN movies m ON m.id = s.movie_id
            JOIN theaters t ON t.id = s.theater_id
            WHERE b.id = ?
            """,
            (booking_id,),
        ).fetchone()

        result = dict(booking_row)
        result["seats"] = clean_seats
        result["snacks"] = snacks_items
        result["poster"] = (
            booking_row["poster_url"].strip() or f"/api/poster/{booking_row['movie_id']}.svg"
        )
        return jsonify({"booking": result}), 201
    finally:
        conn.close()


@app.route("/api/bookings/<int:booking_id>/cancel", methods=["POST"])
@login_required
def api_cancel_booking(booking_id):
    conn = get_db()
    booking = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
    if not booking:
        conn.close()
        return jsonify({"error": "Booking not found."}), 404

    if booking["user_id"] != session["user_id"] and not session.get("is_admin"):
        conn.close()
        return jsonify({"error": "Unauthorized."}), 403

    if booking["status"] == "CANCELLED":
        conn.close()
        return jsonify({"error": "Booking is already cancelled."}), 400

    conn.execute("UPDATE bookings SET status = 'CANCELLED' WHERE id = ?", (booking_id,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "message": "Ticket cancelled & seats released."})


# -------------------- ADMIN APIs --------------------


@app.route("/api/admin/overview")
@admin_required
def api_admin_overview():
    conn = get_db()
    stats = {
        "total_revenue": conn.execute(
            "SELECT COALESCE(SUM(total_amount), 0) FROM bookings WHERE status = 'CONFIRMED'"
        ).fetchone()[0],
        "confirmed_bookings": conn.execute(
            "SELECT COUNT(*) FROM bookings WHERE status = 'CONFIRMED'"
        ).fetchone()[0],
        "total_movies": conn.execute("SELECT COUNT(*) FROM movies").fetchone()[0],
        "total_users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
    }

    movies = [dict(r) for r in conn.execute("SELECT * FROM movies ORDER BY id DESC").fetchall()]
    theaters = [dict(r) for r in conn.execute("SELECT * FROM theaters ORDER BY city, name").fetchall()]
    shows = [
        dict(r)
        for r in conn.execute(
            """
            SELECT s.*, m.title AS movie_title, t.name AS theater_name, t.city
            FROM shows s
            JOIN movies m ON m.id = s.movie_id
            JOIN theaters t ON t.id = s.theater_id
            ORDER BY s.show_date DESC, s.id DESC
            LIMIT 40
            """
        ).fetchall()
    ]
    bookings = [
        dict(r)
        for r in conn.execute(
            """
            SELECT b.id, b.booking_code, b.seats_json, b.total_amount, b.status, b.payment_method, b.payment_gateway_ref, b.created_at,
                   u.name AS user_name, u.email AS user_email,
                   m.title AS movie_title, s.show_date, s.show_time, t.name AS theater_name
            FROM bookings b
            JOIN users u ON u.id = b.user_id
            JOIN shows s ON s.id = b.show_id
            JOIN movies m ON m.id = s.movie_id
            JOIN theaters t ON t.id = s.theater_id
            ORDER BY b.id DESC
            LIMIT 40
            """
        ).fetchall()
    ]
    conn.close()

    for b in bookings:
        b["seats"] = json.loads(b["seats_json"])

    return jsonify(
        {
            "stats": stats,
            "movies": movies,
            "theaters": theaters,
            "shows": shows,
            "bookings": bookings,
        }
    )


@app.route("/api/admin/movies", methods=["POST"])
@admin_required
def api_admin_add_movie():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    tagline = (data.get("tagline") or "NOW IN CINEMAS").strip()
    description = (data.get("description") or "").strip()
    genre = (data.get("genre") or "Action / Drama").strip()
    language = (data.get("language") or "Hindi").strip()
    formats = (data.get("formats") or "2D,IMAX").strip()
    duration_mins = int(data.get("duration_mins") or 135)
    certification = (data.get("certification") or "UA 13+").strip()
    rating = float(data.get("rating") or 8.5)
    cast_names = (data.get("cast_names") or "Lead Cast").strip()
    poster_url = (data.get("poster_url") or "").strip()
    theme_color = (data.get("theme_color") or "#8b5cf6").strip()
    trailer_url = (data.get("trailer_url") or "").strip()

    if not title or not description:
        return jsonify({"error": "Movie title and description are required."}), 400

    conn = get_db()
    cur = conn.execute(
        """
        INSERT INTO movies (
            title, tagline, description, genre, language, formats,
            duration_mins, certification, rating, votes, cast_names,
            poster_url, theme_color, trailer_url, is_featured
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?, 1)
        """,
        (
            title,
            tagline,
            description,
            genre,
            language,
            formats,
            duration_mins,
            certification,
            rating,
            cast_names,
            poster_url,
            theme_color,
            trailer_url,
        ),
    )
    movie_id = cur.lastrowid

    if data.get("auto_schedule", True):
        sample_theaters = conn.execute("SELECT id FROM theaters LIMIT 4").fetchall()
        today_str = date.today().isoformat()
        tomorrow_str = (date.today() + timedelta(days=1)).isoformat()
        first_fmt = formats.split(",")[0].strip() or "2D"
        for t in sample_theaters:
            conn.execute(
                """
                INSERT INTO shows (movie_id, theater_id, show_date, show_time, format, screen_name, base_price)
                VALUES (?, ?, ?, '04:30 PM', ?, 'AUDI 01', 250),
                       (?, ?, ?, '08:15 PM', ?, 'IMAX LASER', 300)
                """,
                (movie_id, t["id"], today_str, first_fmt, movie_id, t["id"], tomorrow_str, first_fmt),
            )

    conn.commit()
    conn.close()
    return jsonify({"ok": True, "movie_id": movie_id}), 201


@app.route("/api/admin/movies/<int:movie_id>", methods=["DELETE"])
@admin_required
def api_admin_delete_movie(movie_id):
    conn = get_db()
    conn.execute("DELETE FROM movies WHERE id = ?", (movie_id,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/admin/shows", methods=["POST"])
@admin_required
def api_admin_add_show():
    data = request.get_json(silent=True) or {}
    movie_id = data.get("movie_id")
    theater_id = data.get("theater_id")
    show_date = (data.get("show_date") or date.today().isoformat()).strip()
    show_time = (data.get("show_time") or "07:00 PM").strip()
    fmt = (data.get("format") or "2D").strip()
    screen_name = (data.get("screen_name") or "AUDI 01").strip()
    base_price = int(data.get("base_price") or 240)

    if not movie_id or not theater_id:
        return jsonify({"error": "Movie and Theater are required."}), 400

    conn = get_db()
    conn.execute(
        """
        INSERT INTO shows (movie_id, theater_id, show_date, show_time, format, screen_name, base_price)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (movie_id, theater_id, show_date, show_time, fmt, screen_name, base_price),
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True}), 201


@app.route("/api/admin/shows/<int:show_id>", methods=["DELETE"])
@admin_required
def api_admin_delete_show(show_id):
    conn = get_db()
    conn.execute("DELETE FROM shows WHERE id = ?", (show_id,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/admin/sync-live", methods=["POST"])
@admin_required
def api_admin_sync_live():
    """Sync catalog strictly to live Now Playing in India movies (TMDB) + Punjab cinemas (OSM)."""
    conn = get_db()
    items = live_sync.fetch_tmdb_now_playing_india(limit=20)
    updated_posters = 0
    added_movies = 0

    if items:
        live_titles = {x["title"].lower() for x in items}
        placeholders = ",".join("?" for _ in live_titles)
        conn.execute(f"DELETE FROM movies WHERE lower(title) NOT IN ({placeholders})", tuple(live_titles))

        for idx, item in enumerate(items):
            is_feat = 1 if idx < 6 else 0
            existing = conn.execute("SELECT id FROM movies WHERE lower(title) = lower(?)", (item["title"],)).fetchone()
            if existing:
                conn.execute(
                    "UPDATE movies SET poster_url = ?, description = ?, rating = ?, votes = ?, genre = ?, language = ?, is_featured = ? WHERE id = ?",
                    (item["poster_url"], item["description"], item["rating"], item["votes"], item["genre"], item["language"], is_feat, existing["id"]),
                )
                updated_posters += 1
            else:
                conn.execute(
                    """
                    INSERT INTO movies (title, tagline, description, genre, language, formats,
                        duration_mins, certification, rating, votes, cast_names, poster_url, theme_color, trailer_url, is_featured)
                    VALUES (?, ?, ?, ?, ?, 'IMAX,2D', ?, 'UA 13+', ?, ?, ?, ?, '#8b5cf6', ?, ?)
                    """,
                    (
                        item["title"],
                        item["tagline"],
                        item["description"] or f"Now playing in cinemas: {item['title']}",
                        item["genre"],
                        item["language"],
                        item["duration_mins"],
                        item["rating"],
                        item["votes"],
                        item["cast_names"],
                        item["poster_url"],
                        item["trailer_url"],
                        is_feat,
                    ),
                )
                added_movies += 1

    # Sync real Punjab cinemas via OpenStreetMap Nominatim
    added_theaters = 0
    for cin in live_sync.fetch_punjab_cinemas_osm(4):
        exists = conn.execute("SELECT id FROM theaters WHERE lower(name) = lower(?)", (cin["name"],)).fetchone()
        if not exists:
            conn.execute(
                "INSERT INTO theaters (name, city, area, amenities) VALUES (?, ?, ?, ?)",
                (cin["name"], cin["city"], cin["area"], cin["amenities"]),
            )
            added_theaters += 1

    conn.commit()
    ensure_upcoming_shows(conn)
    conn.close()
    return jsonify({
        "ok": True,
        "updated_posters": updated_posters,
        "added_movies": added_movies,
        "added_theaters": added_theaters,
    })


if IS_VERCEL:
    init_db()

if __name__ == "__main__":
    init_db()
    app.run(debug=True, port=5000)
