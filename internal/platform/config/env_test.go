package config

import "testing"

func TestEnvPrefersNeutralNameAndSupportsLegacyFallback(t *testing.T) {
	t.Setenv("INSPECTOR_TEST_VALUE", "neutral")
	t.Setenv("ESINSPECTOR_TEST_VALUE", "legacy")
	if got := Env("INSPECTOR_TEST_VALUE", "ESINSPECTOR_TEST_VALUE", "default"); got != "neutral" {
		t.Fatalf("got %q, want neutral", got)
	}
	t.Setenv("INSPECTOR_TEST_VALUE", "")
	if got := Env("INSPECTOR_TEST_VALUE", "ESINSPECTOR_TEST_VALUE", "default"); got != "legacy" {
		t.Fatalf("got %q, want legacy", got)
	}
	if got := Env("INSPECTOR_MISSING", "", "default"); got != "default" {
		t.Fatalf("got %q, want default", got)
	}
}
