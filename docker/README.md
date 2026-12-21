# Deploy production dengan Docker (target ±200 user bersamaan)

## Arsitektur

```
Browser ──HTTPS──> nginx gateway (SSL/certbot, nginx/kesatria.wiratek.id)
                      │  proxy_pass http://127.0.0.1:3069   (sama seperti sekarang)
                      ▼
               nginx container  (nginx/default.conf: load balancer + cache statis)
                 │            │
                 ▼            ▼
           app (x1)      app-replica (xAPP_REPLICAS, default 2)
           cron ON       cron OFF, SYNCHRONIZE=false
                 │            │
                 └─────┬──────┘
                       ▼
                    Postgres  (di host, server lain, atau container — profile "db")
         volume bersama: uploads/, public/  (file upload user)
```

Kenapa beberapa replika: Node hanya memakai 1 core. Render Handlebars, bcrypt
saat login, dan generate PDF sertifikat semuanya memakan CPU. Dengan 3 instance,
satu request berat tidak memblokir user lain, dan saat satu container restart
masih ada instance lain yang melayani.

## Spesifikasi server yang disarankan

| Beban | vCPU | RAM | Setting |
| --- | --- | --- | --- |
| ±200 user aktif (target) | 4 | 8 GB | `APP_REPLICAS=2` (total 3 instance) |
| Postgres ikut di server yang sama | 4–6 | 8–12 GB | + `--profile db` |
| Server lebih kecil (2 vCPU / 4 GB) | 2 | 4 GB | `APP_REPLICAS=1`, `APP_MEM_LIMIT=1536m`, `APP_HEAP_MB=768`, `PG_SHARED_BUFFERS=512MB` |

**Aktifkan swap** (2–4 GB) di VPS. LibreOffice dan Chromium kadang melonjak
pemakaian RAM-nya, dan tanpa swap OOM killer bisa membunuh Postgres.

### Hitungan koneksi database

```
per instance = DB_POOL_MAX + SESSION_DB_POOL_MAX
total        = (1 + APP_REPLICAS) × per instance  <  max_connections Postgres
contoh       = 3 × (15 + 5) = 60                  <  150
```

Kalau Postgres di host dan `max_connections` masih default 100, angka di atas aman.

## Setup pertama kali di VPS

```bash
# 1. Docker Engine + compose plugin (Docker resmi, bukan docker.io dari apt)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # logout-login setelahnya

# 2. Env
cp .env.example .env
nano .env
#   SESSION_SECRET=<openssl rand -hex 32>
#   DB_HOST=host.docker.internal   (Postgres terpasang di host VPS)
#   DB_HOST=postgres               (Postgres di container, pakai WITH_DB=1)
#   SYNCHRONIZE=false
#   APP_URL / APP_URL_LMS / GOOGLE_LOGIN_CALLBACK_URL pakai domain https

# 3. Jalankan
bash docker/deploy.sh             # atau: WITH_DB=1 bash docker/deploy.sh
# (atau langsung: docker compose -f docker-compose.prod.yml up -d --build)
```

### Kalau Postgres terpasang langsung di host

Container mengakses host lewat `host.docker.internal` (sudah diset di compose).
Postgres di host harus mendengarkan di interface bridge Docker:

```conf
# /etc/postgresql/<versi>/main/postgresql.conf
listen_addresses = 'localhost,172.17.0.1'
# /etc/postgresql/<versi>/main/pg_hba.conf
host  all  all  172.16.0.0/12  scram-sha-256
```

Lalu `sudo systemctl restart postgresql`. Pastikan port 5432 **tidak** terbuka
ke internet (`ufw` hanya izinkan 22/80/443).

### Pindah dari PM2 ke Docker

Port 3069 dipakai PM2 sekarang. Urutan cutover (downtime ±1 menit):

```bash
# file upload lama -> volume Docker (sekali saja)
docker volume create elearning-kesatria_uploads
docker volume create elearning-kesatria_public_files
docker run --rm -v "$PWD/uploads:/from:ro" -v elearning-kesatria_uploads:/to alpine sh -c 'cp -a /from/. /to/ && chown -R 1000:1000 /to'
docker run --rm -v "$PWD/public:/from:ro" -v elearning-kesatria_public_files:/to alpine sh -c 'cp -a /from/. /to/ && chown -R 1000:1000 /to'

docker compose -f docker-compose.prod.yml build
pm2 stop elearning-kesatria && pm2 save
bash docker/deploy.sh
```

Nama volume mengikuti nama folder repo (`<folder>_uploads`). Cek dengan
`docker volume ls` setelah `deploy.sh` pertama kali; kalau berbeda, sesuaikan
nama di perintah copy di atas.

Kalau bermasalah: `docker compose -f docker-compose.prod.yml down && pm2 start elearning-kesatria`.

### nginx gateway (domain kesatria.wiratek.id)

| File | Dipasang di | Fungsi |
| --- | --- | --- |
| `nginx/kesatria.wiratek.id` | server gateway, `/etc/nginx/sites-available/` | domain + SSL (certbot), proxy ke port 3069 |
| `nginx/default.conf` | otomatis di-mount ke container `nginx` | load balancer ke replika, cache file statis |

```bash
# ganti IP_SERVER_APP dulu (127.0.0.1 kalau gateway = server app)
sudo cp nginx/kesatria.wiratek.id /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/kesatria.wiratek.id /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d kesatria.wiratek.id
```

Kalau gateway ada di **server lain**, di `.env` server app set
`HTTP_BIND=<IP internal server app>` (default `127.0.0.1` hanya bisa diakses dari
server itu sendiri), lalu batasi port 3069 di firewall supaya hanya bisa diakses
dari IP gateway.

`nginx.conf` di root repo adalah config lama untuk setup PM2 (kesatriaacademy.com),
tidak dipakai oleh stack Docker ini.

## Deploy dengan `make` (server app)

```bash
make deploy        # git pull --ff-only main + build + migration + rolling update + health check
make help          # target lain: ps, logs, health, migrate, rolling-restart, scale N=3, backup-db, ...
```

`make deploy` menolak jalan kalau branch aktif bukan `main` atau ada perubahan
lokal pada file yang di-track. Butuh `make` (`sudo apt install -y make`).

## Deploy manual & migration

Setiap kali menjalankan

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

service `migrate` otomatis jalan lebih dulu (`typeorm migration:run` dari
`dist/database/migrations`). Container `app` baru dibuat ulang kalau migration
selesai sukses. Kalau migration gagal, `up` berhenti dengan error
`service "migrate" didn't complete successfully`, dan container versi lama tetap
melayani. Cek penyebabnya dengan `docker compose -f docker-compose.prod.yml logs migrate`.

Migration yang sudah pernah jalan tercatat di tabel `migrations`, jadi `up`
berulang kali aman: yang dijalankan hanya migration baru.

`bash docker/deploy.sh` melakukan hal yang sama, tapi urutannya lebih aman untuk
traffic: migration → `app` (ditunggu sehat) → replika → nginx → cek health.

Aturan menulis migration baru (karena jalan otomatis di production):

- Buat **idempoten** (`ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`),
  seperti migration yang sudah ada sekarang.
- Migration yang mengubah data besar atau mengunci tabel lama, jalankan di jam sepi.
- Migration di `_archive/` tidak ikut dijalankan (path-nya hanya `migrations/*.js`).
- **DB baru yang masih kosong**: migration aktif hanya berisi perubahan kecil,
  tidak membuat tabel dari nol, jadi `migrate` akan gagal. Restore dump dulu,
  atau buat skema dari entity sekali saja sebelum `up`:

  ```bash
  docker compose -f docker-compose.prod.yml build
  docker compose -f docker-compose.prod.yml run --rm --no-deps -e SYNCHRONIZE=true migrate \
    node -e "require('./dist/data-source').default.initialize().then(d => d.destroy())"
  ```

## Operasional

```bash
C="docker compose -f docker-compose.prod.yml"

$C ps                                 # status + health
$C logs -f --tail=100 app app-replica # log app
$C logs -f nginx                      # access log (ada upstream & cache status)
docker stats                          # CPU/RAM per container (pengganti pm2 monit)

# Tambah/kurangi replika tanpa rebuild
APP_REPLICAS=3 $C up -d --no-deps app-replica

# Lihat hasil migration terakhir / jalankan ulang manual
$C logs migrate
$C run --rm migrate

# Backup DB (profile db)
$C exec -T postgres pg_dump -U "$DB_USERNAME" -Fc "$DB_NAME" > backup-$(date +%F).dump
```

Volume `uploads`, `public_files`, dan `pgdata` **harus ikut di-backup**; isinya
tidak ada di image.

### Backup otomatis ke Google Drive (menu Super Admin → Backup Data)

Cron backup database (`DB_BACKUP_CRON`, default 03:00 WIB) dan cron backup folder `public` (`PUBLIC_BACKUP_CRON`, default 04:00 WIB) jalan di service `app`, dengan folder Google Drive yang terpisah (`GOOGLE_DRIVE_BACKUP_FOLDER_ID` dan `GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID`).
Backup manual dari menu Super Admin bisa diproses replika mana pun. Image sudah
berisi `pg_dump` dari repo PGDG, dengan versi diatur oleh `PG_CLIENT_VERSION`
(default 17). **Samakan dengan major version server Postgres**, lalu rebuild:

```bash
psql -h <host> -U <user> -d <db> -c 'SHOW server_version'   # mis. 16.4 -> 16
PG_CLIENT_VERSION=16 $C build app

# Backup manual dari terminal (sama dengan tombol di menu Super Admin)
$C exec app node dist/database-backup/backup.cli.js          # backup DB saja
$C exec app node dist/database-backup/backup.cli.js public   # backup folder public saja
$C exec app node dist/database-backup/backup.cli.js all      # backup DB + folder public
```

Kalau versinya beda, pg_dump menolak server yang lebih baru ("server version
mismatch"). Sebaliknya, dump dari pg_dump yang lebih baru bisa gagal di-restore ke
server lama.

### Incremental Sync Folder `public` via `rclone` (OS/Cron, disarankan jika ukuran besar)

Arsip `.tar.gz` bawaan aplikasi memakai `gzip level 1` (`PUBLIC_BACKUP_GZIP_LEVEL=1`) agar ringan di CPU, namun jika ukuran `public` sudah bergiga-giga, lebih efisien memakai **incremental sync** di level OS menggunakan [`scripts/rclone-sync-public.sh`](../scripts/rclone-sync-public.sh) (hanya meng-upload file baru atau berubah):

1. **Install `rclone` di VPS & buat remote Google Drive:**

   ```bash
   sudo apt update && sudo apt install -y rclone
   rclone config   # buat remote bertipe "drive", mis. nama: gdrive (disarankan pakai GOOGLE_OAUTH_CLIENT_ID & SECRET sendiri)
   ```

2. **Uji simulasi (`--dry-run`):**

   ```bash
   # Jika pakai PM2 / folder ./public langsung:
   bash scripts/rclone-sync-public.sh --dry-run

   # Jika pakai Docker volume `public_files` (cek nama pastinya lewat `docker volume ls`):
   RCLONE_DOCKER_VOLUME=<nama_project>_public_files bash scripts/rclone-sync-public.sh --dry-run
   ```

3. **Pasang di OS crontab (`crontab -e`):**

   ```cron
   # Sync incremental tiap hari jam 04:00 WIB (pakai sudo crontab -e jika baca volume Docker)
   0 4 * * * /bin/bash /path/ke/app/scripts/rclone-sync-public.sh >> /var/log/rclone-public-sync.log 2>&1
   ```

4. *(Opsional)* Jika sudah memakai `rclone` di OS, matikan cron arsip `.tar.gz` folder `public` lewat tombol **Nonaktifkan Cron Public** di menu Super Admin (atau `PUBLIC_BACKUP_ENABLED=false` sebelum inisialisasi awal) agar tidak terjadi double backup. Secara default `rclone-sync-public.sh` menyimpan hasil sync ke subfolder `public-sync` (`RCLONE_DEST_SUBDIR=public-sync`) agar tidak menimpa file `public-backup-*.tar.gz`.

## Uji beban sebelum go-live

Pakai skrip k6 di `test/load/` (lihat `test/load/README.md`). Pengganti kolom
PM2 di monitor: pantau `docker stats` dan `$C ps` (jumlah restart / unhealthy).
Target lulus untuk 200 user: error rate < 1% dan p95 < 2 detik di tahap 200.

Kalau p95 naik tapi CPU container app belum penuh, bottleneck biasanya di
Postgres (cek `log_min_duration_statement`: query > 1 detik muncul di
`$C logs postgres`). Kalau CPU app penuh, tambah `APP_REPLICAS` (dengan syarat
vCPU server cukup).

## Hal yang berubah perilakunya saat multi-replika

- **Cron** (reminder cicilan, cleanup gambar, statistik harian) hanya jalan di
  service `app` (`ENABLE_CRON=true`). Jangan set `true` di replika.
- **`SYNCHRONIZE`** hanya dibaca service `app`; replika selalu `false` dan baru
  start setelah `app` sehat.
- **Dashboard live super admin (SSE)**: event dari replika lain baru terlihat di
  heartbeat berikutnya (maks 30 detik).
- **Rate limit login** disimpan di memori per instance, jadi batas efektifnya
  dikali jumlah instance.
- **Cache footer** per instance, berlaku 60 detik.
- **Banner maintenance** di-cache per instance selama 30 detik.
- **Toggle cron backup DB** dari Super Admin disimpan di DB. Instance cron
  menerapkannya maksimal 60 detik kemudian, dan selalu mengecek ulang tepat
  sebelum backup jalan. Status "backup terakhir" dan kunci "sedang berjalan"
  masih per instance, jadi riwayat lengkap ada di folder Google Drive.
- **Sesi login** disimpan di Postgres, jadi user tidak logout saat pindah replika.
  Mengganti `SESSION_SECRET` membuat semua user harus login ulang satu kali.
