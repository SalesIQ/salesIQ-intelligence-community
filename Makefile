# SalesIQ — common dev commands. Run `make help` for a list.
#
# All targets are .PHONY: they do not produce files of the same name.

.PHONY: help setup dev build start stop test test-watch test-coverage lint format format-check db-push db-reset clean

help: ## Show this help
	@awk 'BEGIN {FS = ":.*##"; printf "Usage: make \033[36m<target>\033[0m\n\nTargets:\n"} /^[a-zA-Z_-]+:.*?##/ { printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

setup: ## One-time setup: copy env, start docker, install deps, apply schema
	@test -f .env.local || cp .env.example .env.local
	@docker compose up -d
	@npm install
	@npx prisma db push
	@echo "\n✅ Setup complete. Run 'make dev' to start the server."

dev: ## Run the Next.js dev server (http://localhost:3000)
	npm run dev

build: ## Production build
	npm run build

start: ## Start docker services (postgres + inngest)
	docker compose up -d

stop: ## Stop docker services
	docker compose down

test: ## Run the full test suite
	npm test

test-watch: ## Run tests in watch mode
	npm run test:watch

test-coverage: ## Run tests with coverage report
	npm run test:coverage

lint: ## Lint and format-check
	npm run lint && npm run format:check

format: ## Auto-format the entire codebase
	npm run format

format-check: ## Verify formatting without writing
	npm run format:check

db-push: ## Apply Prisma schema to the database
	npx prisma db push

db-reset: ## Wipe the database and reapply the schema (destructive)
	npx prisma db push --force-reset

clean: ## Remove node_modules, .next, coverage
	rm -rf node_modules .next coverage
