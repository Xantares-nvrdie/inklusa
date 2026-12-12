# Performance & Functional Testing INKLUSA dengan Apache JMeter

Folder ini berisi seluruh konfigurasi JMeter (`.jmx`) untuk menguji aplikasi INKLUSA
(Next.js 16 + Elysia API di `/api` + Better Auth + PostgreSQL).

```
jmeter/
├── plans/                      # Test plan (.jmx), bisa dibuka di JMeter GUI
│   ├── 01-smoke-test.jmx       # Fungsional end-to-end, 1 user
│   ├── 02-load-test.jmx        # Beban normal
│   ├── 03-stress-test.jmx      # Beban naik bertahap sampai patah
│   ├── 04-spike-test.jmx       # Lonjakan mendadak
│   └── 05-endurance-test.jmx   # Soak / durability
├── config/test.properties      # Semua parameter (host, akun, jumlah user, durasi)
├── data/search_terms.csv       # Data untuk CSV Data Set Config
├── scripts/generate_plans.py   # Generator .jmx (opsional, untuk regenerasi)
├── run-tests.sh                # Runner non-GUI + HTML dashboard
└── results/                    # Output .jtl + report HTML (di-gitignore)
```

## ⚠️ Baca dulu sebelum menjalankan

1. **Jangan arahkan ke database production.** Smoke test membuat/menghapus kelas, siswa,
   akun guru, dan membuat action plan (action plan hanya bisa di-*cancel*, tidak dihapus).
   Load/stress/spike/soak juga membuat action plan. `.env` di repo ini bisa menunjuk ke DB
   remote, jadi gunakan database lokal/staging khusus testing.
2. **Siapkan akun.** Akun yang daftar lewat `/register` berstatus *PENDING_APPROVAL* (banned) dan
   tidak bisa login. Jalankan `bun run db:seed` agar ada akun default:
   - Teacher: `teacher@inklusa.id` / `password123`
   - Admin: `admin@inklusa.id` / `admin12345`
3. **Gunakan production build**, bukan `next dev` (dev server jauh lebih lambat sehingga hasil tidak representatif):
   ```bash
   bun run build && bun run start      # http://localhost:3000
   ```
4. **Rate limit Better Auth** aktif di production mode (per IP). Karena itu login dilakukan
   **sekali** di *setUp Thread Group*, cookie sesinya dipakai semua user virtual. Beban login
   diuji terpisah dengan 1 thread + jeda (`login_interval`).
5. Jalankan generator & JMeter dari mesin yang sama dengan server hanya untuk latihan; untuk hasil
   serius, jalankan dari mesin terpisah agar CPU load generator tidak mengganggu server.

## Cara menjalankan

Prasyarat: JMeter 5.6+ (`brew install jmeter`), Java 17+.

```bash
cd jmeter

./run-tests.sh smoke        # fungsional (aman dijalankan pertama)
./run-tests.sh load
./run-tests.sh stress
./run-tests.sh spike
./run-tests.sh endurance    # default 10 menit
./run-tests.sh              # smoke + load + stress + spike
./run-tests.sh all          # + endurance

# target lain
PROTOCOL=https HOST=staging.example.com PORT=443 ./run-tests.sh load

# override parameter apa pun
./run-tests.sh load -Jload_teachers=50 -Jload_duration=300
./run-tests.sh endurance -Jsoak_duration=3600
```

Hasil: `results/<timestamp>/<plan>/report/index.html` (HTML dashboard JMeter: APDEX, response time
over time, percentiles, throughput, error). Buka file itu untuk screenshot laporan.

Membuka di GUI untuk eksplorasi/edit: `jmeter -t plans/01-smoke-test.jmx` (jangan jalankan beban
besar lewat GUI).

## Isi tiap test

### 01 Smoke & Functional (1 user, serial)
| Grup | Yang diuji |
| --- | --- |
| A. Public & Frontend | `/`, `/login`, `/register`, `GET /api/knowledge`, `/api/labs/json` (OpenAPI) |
| B. Negative & Security | Akses tanpa login → **401** (students, action-plans, profile, admin), login salah → 401 |
| C. Teacher Flow | Login → get-session → RBAC (teacher ke `/admin/*` → **403**) → profil → CRUD kelas & siswa → siklus action plan (create → status → reflection → edit → cancel → restore) → validasi (**404**, **422**) → semua halaman teacher → cleanup → logout → 401 |
| D. Admin Flow | Login admin → stats → buat/ban/unban/hapus guru → duplikat email (**400**) → knowledge base → semua halaman admin |

Total 82 request, tiap request punya assertion status code; sebagian juga assertion JSON
(JSONPath), body, dan Duration.

### 02 Load Test (beban normal)
Thread group berjalan paralel selama `load_duration` (default 120 s, ramp 30 s):
Teachers 20 (browse + 15% iterasi menulis), Visitors 10, Admins 2, Login 1 thread.

### 03 Stress Test
4 step; tiap step menambah `stress_step_users` (50) guru setiap `stress_step_interval` (60 s) →
50, 100, 150, 200 user + 20 visitor, lalu ditahan `stress_hold` (60 s). Cari titik di mana
error rate/p95 naik tajam (*breaking point*).

### 04 Spike Test
10 user baseline, lalu pada detik ke-60 lonjakan 150 guru + 50 visitor dalam 5 detik selama 60 s,
kemudian kembali ke baseline. Amati error saat lonjakan dan waktu pemulihan.

### 05 Endurance (Soak)
15 guru + 5 visitor + 1 admin selama `soak_duration` (default 600 s). Cari degradasi bertahap
(response time merayap naik, error muncul belakangan) → indikasi memory leak / pool DB habis.

## Fitur JMeter yang dipakai (bahan laporan eksplorasi)

| Fitur | Dipakai untuk |
| --- | --- |
| Test Plan + User Defined Variables | Kredensial & konstanta |
| HTTP Request Defaults | host/port/protocol dari properti (`-J`) |
| HTTP Header Manager | `Content-Type`, `Origin` (diperlukan CSRF check Better Auth), `Cookie` sesi |
| HTTP Cookie Manager | Sesi login per user di smoke test |
| setUp Thread Group | Login sekali, simpan cookie ke JMeter property |
| Regular Expression Extractor | Ambil `better-auth.session_token` dari header `Set-Cookie` |
| JSR223 PostProcessor (Groovy) | `props.put(...)` agar cookie dibagi ke thread group lain |
| JSON Extractor | Ambil `classId`, `studentId`, `planId`, `slug`, dst. (correlation) |
| Response / JSON Path / Duration Assertion | Validasi status, isi respons, dan SLA waktu |
| CSV Data Set Config | Kata kunci pencarian (`data/search_terms.csv`) |
| Uniform Random Timer / Constant Timer | Think time & pembatasan laju login |
| Throughput Controller | Hanya 10–15% iterasi yang menulis data |
| Simple Controller | Pengelompokan skenario |
| Thread Group (ramp-up, scheduler, delay, duration) | Load, step-stress, spike, soak |
| Functions (`__P`, `__RandomString`, `__jexl3`, `__threadNum`, `__time`) | Parameterisasi & data unik |
| Listeners (Summary, Aggregate, View Results Tree) | Lihat hasil di GUI |
| Non-GUI mode + `-e -o` | HTML Dashboard Report |

## Parameter penting (`config/test.properties`)

| Properti | Default | Arti |
| --- | --- | --- |
| `protocol` / `host` / `port` / `origin` | http / localhost / 3000 | Target (di-set otomatis oleh `run-tests.sh`) |
| `teacher_email` / `teacher_password` | teacher@inklusa.id / password123 | Akun guru |
| `admin_email` / `admin_password` | admin@inklusa.id / admin12345 | Akun admin |
| `max_response_ms` | 5000 | Batas Duration Assertion |
| `load_teachers` `load_visitors` `load_admins` `load_ramp` `load_duration` | 20 10 2 30 120 | Load test |
| `stress_step_users` `stress_step_interval` `stress_hold` | 50 60 60 | Stress test |
| `spike_users` `spike_delay` `spike_duration` `spike_total` | 150 60 60 180 | Spike test |
| `soak_teachers` `soak_duration` | 15 600 | Endurance |

## Membersihkan data hasil test

Action plan yang dibuat selama test hanya ter-*cancel*. Hapus lewat SQL (ke DB testing):

```sql
DELETE FROM action_plans WHERE goal LIKE '[JMeter]%';
```

Kelas/siswa/akun guru buatan smoke test sudah dibersihkan otomatis di akhir alur.

## Regenerasi plan

Semua `.jmx` dihasilkan oleh `scripts/generate_plans.py`. Jika menambah endpoint:

```bash
python3 scripts/generate_plans.py
```

## Tips menulis laporan

- Ambil dari HTML Dashboard: **Statistics** (avg, p90/p95/p99, error %), **Response Times Over Time**,
  **Active Threads Over Time**, **Transactions Per Second**, **Top 5 Errors by Sampler**.
- Catat spesifikasi mesin server & load generator, mode server (dev/prod), dan versi (JMeter 5.6.3, Next 16).
- Bandingkan 4 jenis test dalam satu tabel: throughput, avg, p95, error % dan jelaskan *breaking point*.
- Error `429` pada stress test di mode production = rate-limit bekerja (bukan bug aplikasi); sebutkan di analisis.

