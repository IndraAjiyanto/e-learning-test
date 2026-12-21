# Operasional production (Docker) elearning-kesatria. Jalankan di server app,
# dari root repo. Detail arsitektur & tuning: docker/README.md
#
#   make deploy            # git pull main + build + migration + rolling update
#   make help              # daftar semua target
#
# Postgres di container (profile "db"): tambahkan WITH_DB=1, mis. `make deploy WITH_DB=1`.
# Butuh `make` (Ubuntu: sudo apt install -y make).

SHELL := /bin/bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help

COMPOSE_FILE ?= docker-compose.prod.yml
BRANCH       ?= main
WITH_DB      ?= 0
SERVICE      ?= app app-replica
TAIL         ?= 200

COMPOSE := docker compose -f $(COMPOSE_FILE)
ifeq ($(WITH_DB),1)
COMPOSE += --profile db
endif

# Alamat nginx container, dibaca dari .env (sama seperti docker/deploy.sh).
# Tidak pakai `include .env` karena nilai di .env bisa berisi karakter yang
# merusak sintaks make.
HTTP_BIND := $(shell grep -E '^HTTP_BIND=' .env 2>/dev/null | cut -d= -f2)
HTTP_PORT := $(shell grep -E '^HTTP_PORT=' .env 2>/dev/null | cut -d= -f2)
HEALTH_HOST := $(if $(filter-out 0.0.0.0,$(HTTP_BIND)),$(HTTP_BIND),127.0.0.1)
HEALTH_URL  := http://$(HEALTH_HOST):$(or $(HTTP_PORT),3069)/healthz

.PHONY: help deploy pull build migrate up rolling-restart down ps logs logs-nginx \
        logs-migrate health stats scale shell nginx-reload \
        backup-db backup-public backup-all prune check-env

help: ## Tampilkan daftar target
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z_-]+:.*## / {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo
	@echo "  Variabel: WITH_DB=1 (Postgres di container), SERVICE=\"app nginx\", TAIL=500, N=3 (scale)"

check-env:
	@test -f .env || { echo "File .env tidak ada. Salin dari .env.example lalu isi." >&2; exit 1; }

## ---------- Deploy ----------

deploy: check-env pull ## Deploy versi terbaru BRANCH (default main): pull + build + migration + rolling update + health check
	WITH_DB=$(WITH_DB) bash docker/deploy.sh

pull: ## git pull --ff-only dari BRANCH (gagal kalau ada perubahan lokal / beda branch)
	@cur="$$(git rev-parse --abbrev-ref HEAD)"; \
	if [ "$$cur" != "$(BRANCH)" ]; then \
	  echo "Branch aktif '$$cur', bukan '$(BRANCH)'. Checkout dulu atau set BRANCH=$$cur." >&2; exit 1; \
	fi
	@if [ -n "$$(git status --porcelain --untracked-files=no)" ]; then \
	  echo "Ada perubahan lokal pada file yang di-track:" >&2; git status --short --untracked-files=no >&2; exit 1; \
	fi
	git fetch origin $(BRANCH)
	@echo "==> Commit yang akan di-deploy:"; git log --oneline -30 HEAD..origin/$(BRANCH)
	git merge --ff-only origin/$(BRANCH)

build: check-env ## Build image tanpa mengganti container yang jalan
	$(COMPOSE) build app

migrate: check-env ## Jalankan migration TypeORM yang belum tercatat
	$(COMPOSE) run --rm --no-deps migrate

up: check-env ## docker compose up -d (migration otomatis jalan lebih dulu)
	$(COMPOSE) up -d

rolling-restart: check-env ## Restart app lalu replika satu per satu tanpa rebuild (mis. setelah ubah .env)
	$(COMPOSE) up -d --no-deps --force-recreate --wait --wait-timeout 180 app
	$(COMPOSE) up -d --no-deps --force-recreate --wait --wait-timeout 180 app-replica
	$(COMPOSE) up -d --no-deps --wait nginx
	@$(MAKE) --no-print-directory health

down: ## Matikan seluruh stack (site DOWN sampai `make up`)
	@read -r -p "Matikan semua container production? [y/N] " ans; [ "$$ans" = "y" ] || { echo "Batal."; exit 1; }
	$(COMPOSE) down

## ---------- Monitoring ----------

ps: ## Status container + health
	$(COMPOSE) ps

logs: ## Ikuti log SERVICE (default: app app-replica)
	$(COMPOSE) logs -f --tail=$(TAIL) $(SERVICE)

logs-nginx: ## Ikuti access log nginx container (upstream, cache status)
	$(COMPOSE) logs -f --tail=$(TAIL) nginx

logs-migrate: ## Log migration terakhir
	$(COMPOSE) logs --tail=$(TAIL) migrate

health: ## Cek /healthz lewat nginx container
	@curl -fsS --max-time 10 "$(HEALTH_URL)" && echo || { echo "Health check GAGAL: $(HEALTH_URL)" >&2; exit 1; }

stats: ## CPU/RAM per container (sekali tampil)
	docker stats --no-stream

## ---------- Operasional ----------

scale: check-env ## Ubah jumlah replika tanpa rebuild: make scale N=3
	@test -n "$(N)" || { echo "Pakai: make scale N=<jumlah>" >&2; exit 1; }
	APP_REPLICAS=$(N) $(COMPOSE) up -d --no-deps --wait app-replica
	@echo "Catatan: simpan APP_REPLICAS=$(N) di .env supaya tidak kembali saat deploy berikutnya."

shell: ## Shell di container app
	$(COMPOSE) exec app sh

nginx-reload: ## Validasi & reload nginx/default.conf tanpa restart container
	$(COMPOSE) exec nginx nginx -t
	$(COMPOSE) exec nginx nginx -s reload

backup-db: ## Backup DB ke Google Drive (sama dengan tombol di Super Admin)
	$(COMPOSE) exec app node dist/database-backup/backup.cli.js

backup-public: ## Backup folder public ke Google Drive
	$(COMPOSE) exec app node dist/database-backup/backup.cli.js public

backup-all: ## Backup DB + folder public ke Google Drive
	$(COMPOSE) exec app node dist/database-backup/backup.cli.js all

prune: ## Hapus image Docker yang tidak terpakai (dangling)
	docker image prune -f
