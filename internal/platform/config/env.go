// Package config contains process-level configuration helpers shared by platform services.
package config

import "os"

// Env prefers the product-neutral variable and falls back to a legacy name.
// The legacy parameter may be empty when no compatibility alias is needed.
func Env(primary, legacy, fallback string) string {
	if value := os.Getenv(primary); value != "" {
		return value
	}
	if legacy != "" {
		if value := os.Getenv(legacy); value != "" {
			return value
		}
	}
	return fallback
}
