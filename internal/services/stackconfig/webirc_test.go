package stackconfig

import (
	"strings"
	"testing"
)

// The panel refuses what the gateway would refuse: system ports, well-known
// services' ports, ranges covering one, malformed entries; ports written as
// numbers in the file are fine.
func TestWebIRCExtraPorts(t *testing.T) {
	k, _ := KeyByName(KeyWebIRCExtraPorts)
	v, err := k.Clean([]any{4353, "8000-8001", " 16667 ", float64(5000), "6697"})
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(v.([]string), ","); got != "4353,8000-8001,16667,5000,6697" {
		t.Errorf("cleaned %q", got)
	}
	for name, bad := range map[string][]any{
		"smtp":           {25},
		"ssh":            {"22"},
		"https":          {"443"},
		"postgres":       {5432},
		"docker":         {"2375"},
		"range over one": {"5000-5500"},
		"low range":      {"1000-1100"},
		"huge range":     {"20000-22000"},
		"backwards":      {"8001-8000"},
		"not a port":     {"irc"},
		"too big":        {70000},
		"fraction":       {4353.5},
		"bool":           {true},
		"duplicate":      {4353, "4353"},
	} {
		if _, err := k.Clean(bad); err == nil {
			t.Errorf("%s: accepted %v", name, bad)
		}
	}
	if _, err := k.Clean([]any{25}); err == nil || !strings.Contains(err.Error(), "system port") {
		t.Errorf("the reason for 25: %v", err)
	}
	if _, err := k.Clean([]any{5432}); err == nil || !strings.Contains(err.Error(), "PostgreSQL") {
		t.Errorf("the reason for 5432: %v", err)
	}
}

func TestWebIRCHostLists(t *testing.T) {
	for _, name := range []string{KeyWebIRCUpstreamAllow, KeyWebIRCUpstreamDeny} {
		k, _ := KeyByName(name)
		v, err := k.Clean([]any{"*.Libera.chat", "irc.oftc.net.", "irc?.example.org"})
		if err != nil || strings.Join(v.([]string), ",") != "*.libera.chat,irc.oftc.net,irc?.example.org" {
			t.Errorf("%s: %v %v", name, v, err)
		}
		for _, bad := range []any{"irc example.org", "http://irc.example.org", "irc..example.org", "", 5} {
			if _, err := k.Clean([]any{bad}); err == nil {
				t.Errorf("%s: accepted %v", name, bad)
			}
		}
		if k.Perm != "services.manage" || k.Services[0] != "webircgateway" {
			t.Errorf("%s: %+v", name, k)
		}
	}
}

// Other lists still want text: numbers are only for the ports.
func TestNumbersOnlyForPorts(t *testing.T) {
	k, _ := KeyByName(KeyTLSCheckHosts)
	if _, err := k.Clean([]any{5}); err == nil {
		t.Error("a number in a host list")
	}
}
