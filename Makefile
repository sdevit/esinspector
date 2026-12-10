.PHONY: all web build dev test clean run

NPM ?= npm
BINARY ?= esinspector
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
LDFLAGS := -s -w -X main.version=$(VERSION)

all: build

web:
	$(NPM) ci --legacy-peer-deps --no-audit --no-fund
	$(NPM) run build

build: web
	go build -trimpath -ldflags "$(LDFLAGS)" -o $(BINARY) .

dev:
	$(NPM) run dev

test:
	go test ./internal/...

test-web:
	$(NPM) run typecheck

run: build
	./$(BINARY)

clean:
	rm -rf node_modules .public dist $(BINARY)
