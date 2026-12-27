// MAXNET Router OS — health_history_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestHealthHistoryRingAndCap(t *testing.T) {
	dir := t.TempDir()
	store := &healthHistoryStore{
		live:        make([]healthSample, 0, healthMaxLive),
		hour:        make([]healthSample, 0, healthMaxHour),
		day:         make([]healthSample, 0, healthMaxDay),
		week:        make([]healthSample, 0, healthMaxWeek),
		storagePath: filepath.Join(dir, "health_7d.json"),
	}
	base := time.Unix(1790000000, 0)
	for i := 0; i < 400; i++ {
		ts := base.Add(time.Duration(i*1800) * time.Second)
		store.mu.Lock()
		s := healthSample{TS: ts.Unix(), CPU: 15, Mem: 55, Phys: 70, Zram: 10, Temp: 48, RxMbps: 12.5, TxMbps: 3.1, Load1: 0.4}
		store.live = appendRing(store.live, s, healthMaxLive)
		store.hour = appendRing(store.hour, s, healthMaxHour)
		store.day = appendRing(store.day, s, healthMaxDay)
		store.week = appendRing(store.week, s, healthMaxWeek)
		store.mu.Unlock()
	}
	store.mu.Lock()
	store.saveLocked()
	store.mu.Unlock()

	fi, err := os.Stat(store.storagePath)
	if err != nil {
		t.Fatalf("expected persisted history file: %v", err)
	}
	if fi.Size() > healthHistMaxBytes {
		t.Fatalf("history file exceeded 96KB cap: %d", fi.Size())
	}
	if len(store.week) != healthMaxWeek || len(store.day) != healthMaxDay || len(store.hour) != healthMaxHour {
		t.Fatalf("unexpected ring lengths: w=%d d=%d h=%d", len(store.week), len(store.day), len(store.hour))
	}
	// Reload into a fresh store and confirm persistence
	store2 := &healthHistoryStore{storagePath: store.storagePath}
	store2.load()
	if len(store2.week) != healthMaxWeek {
		t.Fatalf("reload mismatch: got %d want %d", len(store2.week), healthMaxWeek)
	}
}

func TestComputeProtectionScore(t *testing.T) {
	good := computeProtectionScore(healthSample{CPU: 12, Mem: 45, Temp: 48}, 60, true, true)
	if good.Score < 95 || good.Grade != "OPTIMAL" {
		t.Fatalf("expected OPTIMAL score, got %+v", good)
	}
	bad := computeProtectionScore(healthSample{CPU: 96, Mem: 95, Temp: 82}, 4, false, false)
	if bad.Score >= 50 || bad.Grade != "CRITICAL" {
		t.Fatalf("expected CRITICAL score, got %+v", bad)
	}
}
