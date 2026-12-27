// MAXNET Router OS — device_quota_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import "testing"

func TestApplyQuotaDeltaAndWrap(t *testing.T) {
	q := &deviceQuotaConfig{Enabled: true, LimitBytes: 1000, LastRawRX: 500, LastRawTX: 200}
	if !applyQuotaDelta(q, 800, 350) {
		t.Fatal("expected change")
	}
	if q.UsedRX != 300 || q.UsedTX != 150 {
		t.Fatalf("unexpected delta usage: rx=%d tx=%d", q.UsedRX, q.UsedTX)
	}
	// Simulate reboot / trafficd reset (raw counters drop below LastRaw).
	applyQuotaDelta(q, 120, 40)
	if q.UsedRX != 420 || q.UsedTX != 190 {
		t.Fatalf("unexpected wrap usage: rx=%d tx=%d", q.UsedRX, q.UsedTX)
	}
}
