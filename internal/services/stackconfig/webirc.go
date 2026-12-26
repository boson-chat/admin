package stackconfig

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// The web gateway's port rules, as the stack's webircgateway enforces them
// (images/webircgateway/src/zz_boson_policy.go): the IRC ports are always
// open; others may be added (or all of them, webirc.any_port), except
// system ports and well-known services' ports, which would make the gateway
// a spam relay or a scanner. The panel
// refuses them up front so a save never puts the gateway on its last good
// settings.

// gatewayIRCPorts are open without being listed: IRC's and evrd's (the
// bouncer's) 4353.
var gatewayIRCPorts = [][2]int{{4353, 4353}, {6660, 6669}, {6697, 6697}, {7000, 7000}, {7070, 7070}, {9999, 9999}}

// GatewayForbiddenPorts are never opened (besides everything below 1024).
var GatewayForbiddenPorts = map[int]string{
	1080: "SOCKS proxies", 1433: "SQL Server", 1521: "Oracle", 2049: "NFS", 2375: "the Docker API", 2376: "the Docker API",
	2379: "etcd", 2380: "etcd", 3128: "HTTP proxies", 3306: "MySQL", 3389: "remote desktop", 5432: "PostgreSQL",
	5672: "AMQP", 5900: "VNC", 5984: "CouchDB", 6379: "Redis", 6443: "Kubernetes", 8080: "HTTP proxies", 8443: "HTTPS",
	9042: "Cassandra", 9092: "Kafka", 9200: "Elasticsearch", 9300: "Elasticsearch", 10250: "Kubernetes", 11211: "memcached",
	15672: "RabbitMQ", 27017: "MongoDB",
}

func gatewayIRCPort(p int) bool {
	for _, r := range gatewayIRCPorts {
		if p >= r[0] && p <= r[1] {
			return true
		}
	}
	return false
}

// GatewayPortProblem is "" when the gateway may open port, else why not.
func GatewayPortProblem(p int) string {
	if gatewayIRCPort(p) {
		return ""
	}
	if p < 1024 {
		return fmt.Sprintf("port %d is a system port (mail, SSH, web…), never an IRC one", p)
	}
	if what, ok := GatewayForbiddenPorts[p]; ok {
		return fmt.Sprintf("port %d is %s' port and can't be opened through the gateway", p, what)
	}
	return ""
}

// GatewayPorts checks an extra port ("4353") or range ("8000-8001", at
// most 1000 ports).
func GatewayPorts(s string) (string, error) {
	s = strings.ReplaceAll(strings.TrimSpace(s), " ", "")
	lo, hi, isRange := strings.Cut(s, "-")
	a, err1 := strconv.Atoi(lo)
	b := a
	var err2 error
	if isRange {
		b, err2 = strconv.Atoi(hi)
	}
	if err1 != nil || err2 != nil || a < 1 || b > 65535 || a > b {
		return "", fmt.Errorf("%q must be a port like 4353 or a range like 8000-8001", s)
	}
	if b-a > 1000 {
		return "", fmt.Errorf("%q: a range covers at most 1000 ports", s)
	}
	for p := a; p <= b; p++ {
		if why := GatewayPortProblem(p); why != "" {
			if isRange {
				return "", fmt.Errorf("%s-%d includes %s", lo, b, why)
			}
			return "", fmt.Errorf("%s", why)
		}
	}
	if isRange {
		return fmt.Sprintf("%d-%d", a, b), nil
	}
	return strconv.Itoa(a), nil
}

var hostGlobRe = regexp.MustCompile(`^[a-z0-9*?]([a-z0-9*?.-]*[a-z0-9*?])?$`)

// hostGlob checks a server host glob like *.libera.chat or irc.oftc.net.
func hostGlob(s string) (string, error) {
	s = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(s), "."))
	if len(s) > 253 || !hostGlobRe.MatchString(s) || strings.Contains(s, "..") {
		return "", fmt.Errorf("%q must be a server name, * matching any part, like *.libera.chat", s)
	}
	return s, nil
}

// wholeNumber is a list entry written as a number (extra_ports: [4353]),
// as text.
func wholeNumber(v any) (string, bool) {
	switch n := v.(type) {
	case int:
		return strconv.Itoa(n), true
	case int64:
		return strconv.FormatInt(n, 10), true
	case uint64:
		return strconv.FormatUint(n, 10), true
	case float64:
		if n == math.Trunc(n) && !math.IsInf(n, 0) {
			return strconv.FormatInt(int64(n), 10), true
		}
	}
	return "", false
}
