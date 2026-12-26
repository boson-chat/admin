package stackconfig

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/boson-chat/admin/internal/services/admin"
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

// webirc.any_port: a bool for the gateway, needing services.manage, with
// WEBIRC_ANY_PORT as its default. Turning it on doesn't open what the
// gateway never opens, so extra ports are checked the same either way.
func TestWebIRCAnyPort(t *testing.T) {
	k, ok := KeyByName(KeyWebIRCAnyPort)
	if !ok || k.Kind != KindBool || k.Perm != admin.PermServicesManage || k.Env != "WEBIRC_ANY_PORT" || k.Restart ||
		!slices.Equal(k.Services, []string{"webircgateway"}) {
		t.Fatalf("any_port key: %+v", k)
	}
	for _, v := range []bool{true, false} {
		if got, err := k.Clean(v); err != nil || got != v {
			t.Errorf("%v: %v %v", v, got, err)
		}
	}
	for _, bad := range []any{"true", "yes", 1, []any{8000}} {
		if _, err := k.Clean(bad); err == nil {
			t.Errorf("accepted %v", bad)
		}
	}
	// It sits right after the extra ports on the Web gateway page.
	i := slices.IndexFunc(Keys, func(k Key) bool { return k.Key == KeyWebIRCExtraPorts })
	if i < 0 || i+1 >= len(Keys) || Keys[i+1].Key != KeyWebIRCAnyPort {
		t.Error("any_port isn't after extra_ports")
	}
	// evrd's 4353 is open without being listed.
	if why := GatewayPortProblem(4353); why != "" || !gatewayIRCPort(4353) {
		t.Errorf("4353: %q", why)
	}

	s, path := newSvc(t, "version: 1\n")
	ctx := context.Background()
	var mp *MissingPermissionError
	if _, err := s.Update(ctx, "d", "", Change{Set: map[string]any{KeyWebIRCAnyPort: true}}, only(admin.PermSettingsManage)); !errors.As(err, &mp) {
		t.Fatalf("without services.manage: %v", err)
	}
	if _, err := s.Update(ctx, "d", "", Change{Set: map[string]any{KeyWebIRCAnyPort: true}}, all); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(path)
	if !strings.Contains(string(b), "webirc:\n  any_port: true") {
		t.Errorf("file:\n%s", b)
	}
	if _, err := s.Update(ctx, "d", "", Change{Set: map[string]any{KeyWebIRCExtraPorts: []any{25}}}, all); err == nil {
		t.Error("25 accepted with any_port on")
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
