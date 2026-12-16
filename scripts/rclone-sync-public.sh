#!/usr/bin/env bash
#
# rclone-sync-public.sh — Incremental sync folder public ke Google Drive lewat OS/cron.
#
# Kelebihan dibanding arsip .tar.gz harian:
# - Hanya file baru atau berubah yang di-upload ke Google Drive.
# - Berjalan di luar proses Node.js/NestJS sehingga tidak membebani aplikasi web.
#
# Pemakaian:
#   bash scripts/rclone-sync-public.sh --dry-run   # simulasi tanpa upload/hapus
#   bash scripts/rclone-sync-public.sh             # jalankan incremental sync
#   bash scripts/rclone-sync-public.sh --copy      # hanya upload file baru/berubah (tanpa hapus di Drive)
#
set -euo pipefail

APP_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$APP_ROOT/.env}"

read_env_var() {
  local key="$1"
  if [ -n "${!key:-}" ]; then
    printf '%s' "${!key}"
    return 0
  fi
  if [ ! -f "$ENV_FILE" ]; then
    return 0
  fi
  local line
  line="$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1 || true)"
  if [ -z "$line" ]; then
    return 0
  fi
  local val="${line#*=}"
  val="${val%$'\r'}"
  # Strip matching surrounding single or double quotes
  if [[ "$val" =~ ^\"(.*)\"$ ]]; then
    val="${BASH_REMATCH[1]}"
  elif [[ "$val" =~ ^\'(.*)\'$ ]]; then
    val="${BASH_REMATCH[1]}"
  fi
  printf '%s' "$val"
}

DRY_RUN="${RCLONE_DRY_RUN:-0}"
MODE="$(read_env_var RCLONE_MODE)"
MODE="${MODE:-sync}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      ;;
    --copy)
      MODE="copy"
      ;;
    --sync)
      MODE="sync"
      ;;
    -h|--help)
      sed -n '2,15p' "$0"
      exit 0
      ;;
    *)
      echo "Argumen tidak dikenal: $1" >&2
      exit 1
      ;;
  esac
  shift
done

if [ "$MODE" != "sync" ] && [ "$MODE" != "copy" ]; then
  echo "RCLONE_MODE harus 'sync' atau 'copy', diterima: $MODE" >&2
  exit 1
fi

if ! command -v rclone >/dev/null 2>&1; then
  echo "Error: rclone belum terpasang di OS. Install dulu (mis. sudo apt install -y rclone)." >&2
  exit 1
fi

RCLONE_REMOTE="$(read_env_var RCLONE_REMOTE)"
RCLONE_REMOTE="${RCLONE_REMOTE:-gdrive}"
RCLONE_REMOTE="${RCLONE_REMOTE%:}"

RCLONE_DRIVE_FOLDER_ID="$(read_env_var RCLONE_DRIVE_FOLDER_ID)"
if [ -z "$RCLONE_DRIVE_FOLDER_ID" ]; then
  RCLONE_DRIVE_FOLDER_ID="$(read_env_var GOOGLE_DRIVE_PUBLIC_BACKUP_FOLDER_ID)"
fi

if [ -z "${RCLONE_DEST_SUBDIR+x}" ]; then
  ENV_SUBDIR="$(read_env_var RCLONE_DEST_SUBDIR)"
  if [ -n "$ENV_SUBDIR" ]; then
    RCLONE_DEST_SUBDIR="$ENV_SUBDIR"
  elif grep -qE '^RCLONE_DEST_SUBDIR=' "$ENV_FILE" 2>/dev/null; then
    RCLONE_DEST_SUBDIR=""
  else
    # Default subfolder terpisah agar rclone sync tidak menyentuh file public-backup-*.tar.gz
    RCLONE_DEST_SUBDIR="public-sync"
  fi
fi

RCLONE_SOURCE_DIR="$(read_env_var RCLONE_SOURCE_DIR)"
RCLONE_DOCKER_VOLUME="$(read_env_var RCLONE_DOCKER_VOLUME)"
PUBLIC_BACKUP_SOURCE_DIR="$(read_env_var PUBLIC_BACKUP_SOURCE_DIR)"

if [ -n "$RCLONE_SOURCE_DIR" ]; then
  SOURCE_DIR="$RCLONE_SOURCE_DIR"
elif [ -n "$RCLONE_DOCKER_VOLUME" ]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo "Error: RCLONE_DOCKER_VOLUME diset tetapi perintah docker tidak tersedia." >&2
    exit 1
  fi
  SOURCE_DIR="$(docker volume inspect -f '{{.Mountpoint}}' "$RCLONE_DOCKER_VOLUME")"
elif [ -n "$PUBLIC_BACKUP_SOURCE_DIR" ]; then
  if [[ "$PUBLIC_BACKUP_SOURCE_DIR" = /* ]]; then
    SOURCE_DIR="$PUBLIC_BACKUP_SOURCE_DIR"
  else
    SOURCE_DIR="$APP_ROOT/$PUBLIC_BACKUP_SOURCE_DIR"
  fi
else
  SOURCE_DIR="$APP_ROOT/public"
fi

if [ ! -d "$SOURCE_DIR" ]; then
  echo "Error: Direktori sumber tidak ditemukan: $SOURCE_DIR" >&2
  exit 1
fi

ALLOW_EMPTY="$(read_env_var RCLONE_ALLOW_EMPTY_SOURCE)"
if [ "${ALLOW_EMPTY:-0}" != "1" ] && [ -z "$(find "$SOURCE_DIR" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null)" ]; then
  echo "Error: Direktori sumber kosong ($SOURCE_DIR). Sync dibatalkan untuk mencegah penghapusan data di Google Drive." >&2
  echo "Set RCLONE_ALLOW_EMPTY_SOURCE=1 jika memang sengaja ingin sync folder kosong." >&2
  exit 1
fi

DEST_PATH="${RCLONE_REMOTE}:"
if [ -n "$RCLONE_DEST_SUBDIR" ]; then
  DEST_PATH="${RCLONE_REMOTE}:${RCLONE_DEST_SUBDIR#/}"
fi

LOCK_FILE="${RCLONE_LOCK_FILE:-/tmp/elearning-rclone-public-sync.lock}"
if command -v flock >/dev/null 2>&1; then
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    echo "Melewati sync: proses rclone-sync-public sebelumnya masih berjalan."
    exit 0
  fi
fi

RCLONE_TRANSFERS="$(read_env_var RCLONE_TRANSFERS)"
RCLONE_CHECKERS="$(read_env_var RCLONE_CHECKERS)"
RCLONE_DRIVE_CHUNK_SIZE="$(read_env_var RCLONE_DRIVE_CHUNK_SIZE)"
RCLONE_TPS_LIMIT="$(read_env_var RCLONE_TPS_LIMIT)"
RCLONE_LOG_LEVEL="$(read_env_var RCLONE_LOG_LEVEL)"
RCLONE_LOG_FILE="$(read_env_var RCLONE_LOG_FILE)"
RCLONE_CONFIG_PATH="$(read_env_var RCLONE_CONFIG)"

ARGS=(
  "$MODE"
  "$SOURCE_DIR"
  "$DEST_PATH"
  --fast-list
  --transfers="${RCLONE_TRANSFERS:-4}"
  --checkers="${RCLONE_CHECKERS:-8}"
  --drive-chunk-size="${RCLONE_DRIVE_CHUNK_SIZE:-32M}"
  --tpslimit="${RCLONE_TPS_LIMIT:-10}"
  --tpslimit-burst=10
  --exclude="public-backup-*.tar.gz"
  --log-level="${RCLONE_LOG_LEVEL:-INFO}"
)

if [ -n "$RCLONE_DRIVE_FOLDER_ID" ]; then
  ARGS+=(--drive-root-folder-id="$RCLONE_DRIVE_FOLDER_ID")
fi

if [ -n "$RCLONE_CONFIG_PATH" ]; then
  ARGS+=(--config="$RCLONE_CONFIG_PATH")
fi

if [ -n "$RCLONE_LOG_FILE" ]; then
  mkdir -p "$(dirname "$RCLONE_LOG_FILE")"
  ARGS+=(--log-file="$RCLONE_LOG_FILE")
fi

if [ "$DRY_RUN" = "1" ]; then
  ARGS+=(--dry-run)
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Mulai rclone $MODE: $SOURCE_DIR -> $DEST_PATH (folder_id=${RCLONE_DRIVE_FOLDER_ID:-default}, dry_run=$DRY_RUN)"
rclone "${ARGS[@]}"
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Selesai rclone $MODE."
