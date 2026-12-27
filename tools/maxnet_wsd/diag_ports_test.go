// MAXNET Router OS — diag_ports_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
	"net"
	"testing"
	"time"
)

func TestParseDiagPortBatch(t *testing.T) {
	ports, s, e, err := parseDiagPortBatch("443, 22, 80, 22, invalid, 70000", "", "")
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(ports) != 3 || s != 22 || e != 443 {
		t.Fatalf("unexpected ports=%v s=%d e=%d", ports, s, e)
	}

	rPorts, rs, re, err := parseDiagPortBatch("", "1", "1024")
	if err != nil || len(rPorts) != 1024 || rs != 1 || re != 1024 {
		t.Fatalf("unexpected range len=%d rs=%d re=%d err=%v", len(rPorts), rs, re, err)
	}

	capped, cs, ce, err := parseDiagPortBatch("", "1", "65535")
	if err != nil || len(capped) != 2048 || cs != 1 || ce != 2048 {
		t.Fatalf("expected batch cap 2048, got len=%d cs=%d ce=%d err=%v", len(capped), cs, ce, err)
	}
}

func TestScanTCPPortsBatchFindsOpenPort(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen failed: %v", err)
	}
	defer ln.Close()
	go func() {
		for {
			c, aerr := ln.Accept()
			if aerr != nil {
				return
			}
			_ = c.Close()
		}
	}()
	openPort := ln.Addr().(*net.TCPAddr).Port
	ports := []int{openPort}
	if openPort > 1 {
		ports = append([]int{openPort - 1}, ports...)
	}
	open := scanTCPPortsBatch(context.Background(), net.ParseIP("127.0.0.1"), ports, 300*time.Millisecond, 8)
	found := false
	for _, r := range open {
		if r.Port == openPort && r.Status == "open" {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected port %d to be detected open, got %+v", openPort, open)
	}
}
