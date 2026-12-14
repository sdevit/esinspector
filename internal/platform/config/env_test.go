package config

import "testing"

func TestEnvUsesValueOrFallback(t *testing.T) {
	t.Setenv("INSPECTOR_TEST_VALUE", "configured")
	if got := Env("INSPECTOR_TEST_VALUE", "default"); got != "configured" {
		t.Fatalf("got %q, want configured", got)
	}
	t.Setenv("INSPECTOR_TEST_VALUE", "")
	if got := Env("INSPECTOR_TEST_VALUE", "default"); got != "default" {
		t.Fatalf("got %q, want default", got)
	}
}
