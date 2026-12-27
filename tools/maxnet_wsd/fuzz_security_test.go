// MAXNET Router OS — fuzz_security_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func FuzzReadWSFrame(f *testing.F) {
	f.Add([]byte{0x81, 0x80, 0x00, 0x00, 0x00, 0x00})
	f.Add([]byte{0x81, 0x85, 0x01, 0x02, 0x03, 0x04, 'h' ^ 1, 'e' ^ 2, 'l' ^ 3, 'l' ^ 4, 'o' ^ 1})
	f.Add([]byte{0x82, 0xfe, 0x00, 0x10})
	f.Add([]byte{0x89, 0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff})
	f.Fuzz(func(t *testing.T, data []byte) {
		r := bufio.NewReader(bytes.NewReader(data))
		_, payload, err := readWSFrame(r, 4096)
		if err == nil && len(payload) > 4096 {
			t.Fatalf("readWSFrame exceeded maxLen: %d", len(payload))
		}
	})
}

func FuzzParseTerminalControlMessage(f *testing.F) {
	f.Add([]byte(`{"type":"resize","cols":80,"rows":24}`))
	f.Add([]byte(`{"type":"auth","token":"abc"}`))
	f.Add([]byte(`{"type":"input","data":"ls\n"}`))
	f.Add([]byte(`{`))
	f.Fuzz(func(t *testing.T, data []byte) {
		_, _, _, _, _ = parseTerminalControlMessage(data)
	})
}

func FuzzParseIPv6NeighOutput(f *testing.F) {
	f.Add("fe80::1 dev br-lan lladdr aa:bb:cc:dd:ee:ff REACHABLE\n")
	f.Add("2001:db8::1 dev eth0 FAILED\n")
	f.Add("garbage\x00\n\r")
	f.Fuzz(func(t *testing.T, out string) {
		_ = parseIPv6NeighOutput(out)
	})
}

func FuzzParseIPv6RouteOutput(f *testing.F) {
	f.Add("default via fe80::1 dev wan proto ra metric 1024\n")
	f.Add("2001:db8::/64 dev br-lan proto kernel metric 256\n")
	f.Add("\x00\xff")
	f.Fuzz(func(t *testing.T, out string) {
		_ = parseIPv6RouteOutput(out)
	})
}

func FuzzCleanTSVField(f *testing.F) {
	f.Add("phone\t10.0.0.1\r\n\x00")
	f.Add("normal-host")
	f.Fuzz(func(t *testing.T, in string) {
		out := cleanTSVField(in)
		if strings.ContainsAny(out, "\t\r\n\x00") {
			t.Fatalf("cleanTSVField leaked control char: %q", out)
		}
	})
}

func FuzzSanitizeDomain(f *testing.F) {
	f.Add("EXAMPLE.COM.")
	f.Add("https://sub.example.com/path")
	f.Add("bad;id")
	f.Fuzz(func(t *testing.T, in string) {
		out := sanitizeDomain(in)
		if strings.ContainsAny(out, "\r\n\t /\\;'\"`$") {
			t.Fatalf("sanitizeDomain leaked unsafe char: %q", out)
		}
	})
}

func FuzzSanitizeHeaderFilename(f *testing.F) {
	f.Add(`report.pdf`)
	f.Add("a\r\nX-Evil: 1\"\\../b")
	f.Fuzz(func(t *testing.T, in string) {
		out := sanitizeHeaderFilename(in)
		if strings.ContainsAny(out, "\r\n\"") {
			t.Fatalf("sanitizeHeaderFilename leaked header injection char: %q", out)
		}
	})
}

func FuzzParseDiagPortBatch(f *testing.F) {
	f.Add("22,80,443", "", "")
	f.Add("", "1", "1024")
	f.Add("999999,-1,abc", "0", "70000")
	f.Fuzz(func(t *testing.T, portsArg, startArg, endArg string) {
		ports, _, _, _ := parseDiagPortBatch(portsArg, startArg, endArg)
		for _, p := range ports {
			if p < 1 || p > 65535 {
				t.Fatalf("parseDiagPortBatch returned out-of-range port: %d", p)
			}
		}
	})
}

func FuzzParseUsableBenchPeerIP(f *testing.F) {
	f.Add("10.0.0.2")
	f.Add("127.0.0.1")
	f.Add("::ffff:10.0.0.2")
	f.Add("fe80::1%eth0")
	f.Add("8.8.8.8")
	f.Fuzz(func(t *testing.T, s string) {
		ip, ok := parseUsableBenchPeerIP(s)
		if ok {
			if ip == nil || ip.IsLoopback() || strings.Contains(s, "%") {
				t.Fatalf("parseUsableBenchPeerIP accepted unsafe IP %q", s)
			}
		}
	})
}

func FuzzIsTrustedStorageOrigin(f *testing.F) {
	f.Add("10.0.0.1:5000", "http://10.0.0.1:5000")
	f.Add("10.0.0.1:5000", "http://evil.example")
	f.Add("10.0.0.1:5000", "null")
	f.Fuzz(func(t *testing.T, host, origin string) {
		req := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:5000/files/share", nil)
		req.Host = host
		_ = isTrustedStorageOrigin(req, origin)
	})
}

func FuzzDecryptMeshPayload(f *testing.F) {
	f.Add(strings.Repeat("ab", 32), "nonce", "deadbeef")
	f.Add("short", "", "")
	f.Fuzz(func(t *testing.T, key, nonce, data string) {
		env := &MeshEnvelope{
			ApID:       "aa:bb:cc:dd:ee:ff",
			Nonce:      nonce,
			Ts:         1700000000,
			Ciphertext: data,
		}
		_, _ = decryptMeshPayload(key, env)
	})
}

func FuzzSanitizeStorageNextPath(f *testing.F) {
	f.Add("/movies/a.mp4")
	f.Add("//evil.example")
	f.Add(`/\evil`)
	f.Add("/%5cevil")
	f.Fuzz(func(t *testing.T, raw string) {
		out := sanitizeStorageNextPath(raw)
		if !strings.HasPrefix(out, "/") || strings.HasPrefix(out, "//") || strings.Contains(out, "\\") {
			t.Fatalf("sanitizeStorageNextPath returned unsafe redirect %q", out)
		}
	})
}
