COMPOSE := docker compose

-include .env
export

.PHONY: up
up: repositories ## Build and start the whole system. Open http://localhost:5173 when it ends.
	$(COMPOSE) up --build --wait

.PHONY: repositories
repositories: ## Get the code of each service, at the versions that work together.
	@for service in api=ARTA.Gestao.API web=ARTA.Gestao.WEB sso=ARTA.SSO notifications=ARTA.Notifications flags=ARTA.Flags credits=ARTA.Credits backoffice-api=ARTA.Backoffice.API backoffice-web=ARTA.Backoffice.WEB; do \
		./get-service.sh "$${service%%=*}" "$${service#*=}" || exit 1; \
	done

.PHONY: e2e
e2e: ## Use the app in a browser, as a person would. It needs a new system, from `make up-e2e`.
	cd e2e && npm ci && npx playwright install chromium && npm test -- $(ONLY)

.PHONY: up-e2e
up-e2e: repositories ## Start a new system for the browser tests. It deletes what the last one had.
	$(COMPOSE) down --volumes
	ADMIN_USER_IDS=1,2,3 LIMITS_MULTIPLIER=40 EMAILS_PER_HOUR=2000 EMAILS_PER_DAY=2000 \
		MAILBOX_ALLOWS='@example\.com$$' EMAIL_WAIT_SECONDS=0 $(COMPOSE) up --build --wait
	@# Each test makes its account, and the logins of one app take 200 new ones an hour. The count begins below zero
	$(COMPOSE) exec -T redis sh -c 'redis-cli -n 1 SET "login:limit:register:$$(printf gestao | sha256sum | cut -d" " -f1)" -2000 EX 86400'

.PHONY: logs
logs: ## Follow the logs of all services.
	$(COMPOSE) logs -f

.PHONY: down
down: ## Stop everything.
	$(COMPOSE) down

.PHONY: reset
reset: ## Stop everything and delete all the data.
	$(COMPOSE) down --volumes

.DEFAULT_GOAL := help
help:
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' Makefile | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'
