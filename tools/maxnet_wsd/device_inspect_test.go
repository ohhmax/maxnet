// MAXNET Router OS — device_inspect_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"testing"
)

func TestIsAllowedLANScanIP(t *testing.T) {
	allowed := []string{"10.0.0.1", "10.0.0.141", "192.168.1.50", "172.16.0.10", "172.31.255.2"}
	for _, ip := range allowed {
		if _, ok := isAllowedLANScanIP(ip); !ok {
			t.Fatalf("expected LAN IP %s allowed", ip)
		}
	}
	blocked := []string{"", "127.0.0.1", "8.8.8.8", "1.1.1.1", "169.254.1.1", "172.32.0.1", "::1", "not-an-ip"}
	for _, ip := range blocked {
		if _, ok := isAllowedLANScanIP(ip); ok {
			t.Fatalf("expected IP %q rejected", ip)
		}
	}
}
