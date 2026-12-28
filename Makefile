.PHONY: setup build run check lint types test frontend-types frontend-test smoke

setup: ## Install everything needed for development
	python3.12 -m venv .venv
	.venv/bin/pip install -q -r backend/requirements-dev.txt
	cd frontend && npm ci

build: ## Build the frontend into frontend/dist
	cd frontend && npm run build

run: build ## Run without Docker, with the assignment's test secret
	STAYFINDER_SECRET=sf_test_secret_123 FAKE_SECRET=sf_test_secret_123 .venv/bin/python backend/run.py

check: build ## Run every check at the same time
	$(MAKE) -j lint types test frontend-types frontend-test

lint:
	cd backend && ../.venv/bin/ruff check . && ../.venv/bin/ruff format --check .

types:
	cd backend && ../.venv/bin/mypy .

test:
	cd backend && ../.venv/bin/pytest -q

frontend-types:
	cd frontend && npm run check

frontend-test:
	cd frontend && npm test

smoke: ## Check the Docker setup in its own temporary project
	scripts/docker_smoke.sh
