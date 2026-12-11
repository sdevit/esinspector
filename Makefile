.PHONY: all web build dev test test-web clean run

NPM ?= npm
BINARY ?= esinspector
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
LDFLAGS := -s -w -X main.version=$(VERSION)

all: build

web:
	cd web && $(NPM) ci --legacy-peer-deps --no-audit --no-fund
	cd web && $(NPM) run build

build: web
	go build -trimpath -ldflags "$(LDFLAGS)" -o $(BINARY) .

dev:
	cd web && $(NPM) run dev

test:
	go test -race ./internal/...
	go vet ./internal/...

test-web:
	cd web && $(NPM) run typecheck

run: build
	./$(BINARY)

clean:
	rm -rf web/node_modules web/.public web/dist .public dist $(BINARY)
