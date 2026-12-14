// Package config contains process-level configuration helpers shared by platform services.
package config

import "os"

// Env returns a non-empty environment value or its fallback.
func Env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}
