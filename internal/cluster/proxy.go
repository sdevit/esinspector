package cluster

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
)

var globalProxy atomic.Pointer[url.URL]

// SetGlobalProxy configures the outbound proxy used by all cluster clients.
// Empty URL disables the application-level proxy and restores environment defaults.
func SetGlobalProxy(raw string) error {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		globalProxy.Store(nil)
		return nil
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "socks5" && u.Scheme != "socks5h") {
		return fmt.Errorf("proxy URL must use http, https, socks5 or socks5h")
	}
	if u.User != nil && (u.User.Username() == "" || strings.ContainsAny(u.User.Username(), "\\r\\n")) {
		return fmt.Errorf("invalid proxy credentials")
	}
	globalProxy.Store(u)
	return nil
}

func configureProxy(tr *http.Transport) {
	if u := globalProxy.Load(); u != nil {
		proxyURL := *u
		tr.Proxy = http.ProxyURL(&proxyURL)
	} else {
		tr.Proxy = http.ProxyFromEnvironment
	}
}
