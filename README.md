<div align="center">

  <h1>🎬 Cine &amp; Pop</h1>
  <p><strong>Full-Stack Cinema Ticketing, Live Discovery &amp; Regional Management Platform</strong></p>

  <p>
    <a href="https://github.com/Marwaha-V/CineAndPop_12300514_MinorProject"><img src="https://img.shields.io/badge/GitHub-CineAndPop__12300514__MinorProject-181717?style=for-the-badge&logo=github" alt="GitHub Repo" /></a>
    <img src="https://img.shields.io/badge/Zero_Convenience_Fee-₹0-10B981?style=for-the-badge" alt="Zero Convenience Fee" />
    <img src="https://img.shields.io/badge/Gurmukhi_UI-EN_%7C_ਪੰਜਾਬੀ-8B5CF6?style=for-the-badge" alt="Gurmukhi Support" />
  </p>

  <p>
    <strong>Minor Project &amp; Industrial Training Report</strong> — B.Tech CSE (AI), Batch 2023–2027<br/>
    <strong>Student:</strong> Vansh Marwaha (Roll No. <code>12300514</code>, Section <code>C55B</code>) &nbsp;|&nbsp; <strong>Project Coordinator &amp; Guide:</strong> Dr. Shikha<br/>
    <strong>Department of Computer Science &amp; Engineering, DAV University, Jalandhar</strong><br/>
    <sub>Industrial Training: Backend AI Engineering Internship at <strong>FlyRank.ai (FlyRank Corp.)</strong></sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Python-3.13-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python" />
    <img src="https://img.shields.io/badge/Flask-3.0+-000000?style=for-the-badge&logo=flask&logoColor=white" alt="Flask" />
    <img src="https://img.shields.io/badge/SQLite-ACID_3NF-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/TMDB_API-Live_Movies-01B4E4?style=for-the-badge&logo=themoviedatabase&logoColor=white" alt="TMDB" />
    <img src="https://img.shields.io/badge/OpenStreetMap-Live_Theaters-7EBC6F?style=for-the-badge&logo=openstreetmap&logoColor=white" alt="OSM" />
    <img src="https://img.shields.io/badge/Web_Audio_API-Zero_Assets-EC4899?style=for-the-badge" alt="Web Audio API" />
  </p>

</div>

---

## ✨ What Makes Cine & Pop Different?

| Feature | BookMyShow | District | **Cine & Pop** |
| :--- | :---: | :---: | :---: |
| **Convenience Fee** | ₹30–₹65 + GST | ₹25–₹40 | **₹0 (100% Transparent)** |
| **Movie Verdicts** | Inflated `92%` PR scores | Static ratings | **MocTale-Style `Go For It / Timepass / Skip` + `Theatre Worthy %`** |
| **Time-First Discovery** | Movie-first only | Movie-first only | **'Tonight Near Me' Live Showtime Timeline** |
| **Group Decision Making** | None | None | **Live Watch-Party Poll** (`/?poll=WP-XXXXXX`) + **Split-Pay** |
| **Regional Punjab Focus** | Secondary tab | Minimal | **Punjab Theaters + Full `EN \| ਪੰਜਾਬੀ` Gurmukhi UI** |
| **Seat Selection UX** | Basic grid | Basic grid | **Auto-Pick Best Seats + Dolby Acoustic Score + 5-Min Live Hold** |
| **Sound Feedback** | Silent | Silent | **Zero-Asset Web Audio API Synthesizer** |
| **Cancellation Policy** | Partial / strict | Non-refundable | **1-Click 100% Refund Pass** |

---

## 🚀 Key Implemented Features

### 1. Live Movies, Trailers & Automatic City Theater Discovery
- **TMDB Live Sync (`live_sync.py`):** Pulls **currently-in-cinemas** releases in India (`/movie/now_playing?region=IN`), official `w500` posters, cast lists, and on-demand YouTube trailers (`/api/movies/<id>/trailer`).
- **OpenStreetMap City Discovery (`/api/theaters/discover`):** Selecting any city automatically discovers real cinema venues via OpenStreetMap Nominatim and schedules upcoming shows.

### 2. MocTale-Inspired Verdicts & No-Spoiler Micro-Reviews
- **Live Verdict Meter:** One-click community voting for **Go For It**, **Timepass**, or **Skip** persisted in SQLite.
- **Theatre Worthy vs. Wait for OTT:** Distinct per-movie community breakdown helping users decide before buying tickets.
- **No-Spoiler Friend Reactions:** 140-character spoiler-free micro-reviews inside every movie detail page.

### 3. Time-First 'Tonight Timeline' & 'Watch-Party Poll'
- **Tonight Timeline:** Filter all shows tonight by time slot (`10:30 AM`, `01:45 PM`, `05:15 PM`, `08:30 PM`, `10:45 PM`) and jump straight to seat selection.
- **Group Watch-Party Poll:** Pick 2–4 movies, generate a live shareable `/?poll=WP-XXXXXX` link for friends to vote, and book the winning movie in one click.

### 4. Immersive Cinema UI & Smart Checkout
- **5-Second Velvet Theatre Curtain Loader** + **3D Auto-Slide Hero Carousel** + **Top 10 Ranked Row**.
- **MocTale-Style Split Auth Modal:** 3-column endlessly scrolling movie poster marquee with animated VIP welcome transition on Sign In / Sign Up.
- **Smart Seat Picker & Checkout:** **Auto-Pick Best Seats** (center Dolby sweet spot), **5-Minute Live Seat Hold**, **Dynamic Crowd Heatmap**, **In-Seat Interval Snack Delivery**, **Group Split-Pay**, **Leave-By Commute Timer**, **Trivia Reward (`TRIVIA50`)**, and **Cine & Pop Pay** (UPI QR & 3D-Secure OTP `842910`).

---

## 🛠️ Tech Stack & Project Structure

```text
CineAndPop_12300514_MinorProject/
├── app.py                                   # Flask backend, SQLite 3NF schema & REST APIs
├── live_sync.py                             # TMDB Now Playing, YouTube trailers & OSM city theaters
├── district.db                              # Embedded SQLite database (auto-initialized)
├── requirements.txt                         # Flask>=3.0.0
├── templates/
│   └── index.html                           # Single-page cinema UI, modals & theatre curtain loader
├── static/
│   ├── styles.css                           # Dark glassmorphic UI, 3D hero, marquee & animations
│   └── app.js                               # State engine, Web Audio synth, Gurmukhi i18n & Fetch API
├── CineAndPop_MinorProject_12300514.pdf     # Official 25-page Minor Project Report (PDF)
└── CineAndPop_MinorProject_12300514.docx    # Official Minor Project Report (Editable DOCX)
```

---

## ⚡ Quick Start (Run Locally Without Any External Setup)

```bash
# 1. Clone the repository
git clone https://github.com/Marwaha-V/CineAndPop_12300514_MinorProject.git
cd CineAndPop_12300514_MinorProject

# 2. Install dependency
pip install -r requirements.txt

# 3. Start the server
python app.py
```

Open **`http://127.0.0.1:5000`** in Chrome or Edge.

### 🔑 Demo Accounts & Promo Codes
| Role | Email | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Standard User** | `demo@cinepop.in` | `demo123` | Name: `Aarav Sharma` |
| **Administrator** | `admin@cinepop.in` | `admin123` | Name: `Vansh` (Admin Console & Live Sync) |

- **Promo Codes:** `CINEPOP50` (50% off up to ₹180) · `PUNJAB100` (₹100 off) · `TRIVIA50` (₹50 off) · `BOGO` (Buy 1 Get 1)
- **Sandbox Card 3DS OTP:** `842910` (or click *Auto-Fill OTP* in the gateway modal)

---

<div align="center">
  <sub>Built with ❤️ at <strong>DAV University, Jalandhar</strong> — Department of Computer Science &amp; Engineering</sub>
</div>
