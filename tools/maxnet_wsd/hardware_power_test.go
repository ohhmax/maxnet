// MAXNET Router OS — hardware_power_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPowerStateTransitions(t *testing.T) {
	dir := t.TempDir()
	bootFile := filepath.Join(dir, "boot_id")
	stateFile := filepath.Join(dir, "power_state.json")
	pstoreDir := filepath.Join(dir, "pstore")
	if err := os.MkdirAll(pstoreDir, 0700); err != nil {
		t.Fatal(err)
	}
	mgr := &hwPowerManager{
		statePath:     stateFile,
		histPath:      filepath.Join(dir, "hw_hist.json"),
		bootIDPath:    bootFile,
		pstoreDir:     pstoreDir,
		alertCooldown: map[string]int64{},
	}

	// 1. First boot creates baseline without false outage.
	_ = os.WriteFile(bootFile, []byte("boot-1\n"), 0600)
	if ev := mgr.initBootState(time.Unix(1000, 0), "[1.0] mtk-wdt: Watchdog enabled"); ev != nil {
		t.Fatalf("expected nil alert on baseline boot, got %+v", ev)
	}
	if mgr.state.OutageCount != 0 || mgr.state.LastBootType != "baseline" {
		t.Fatalf("unexpected baseline state: %+v", mgr.state)
	}

	// 2. Daemon restart with same boot_id does not trigger outage or increment counts.
	if ev := mgr.initBootState(time.Unix(1200, 0), ""); ev != nil {
		t.Fatalf("expected nil alert on same boot_id restart, got %+v", ev)
	}
	if len(mgr.state.Events) != 1 {
		t.Fatalf("expected 1 event after same boot restart, got %d", len(mgr.state.Events))
	}

	// 3. Clean reboot marker prevents false outage.
	mgr.state.CleanShutdown = true
	mgr.state.LastShutdownTS = 1400
	if err := mgr.saveStateLocked(); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(bootFile, []byte("boot-2\n"), 0600)
	if ev := mgr.initBootState(time.Unix(1500, 0), ""); ev != nil {
		t.Fatalf("expected nil alert on clean reboot, got %+v", ev)
	}
	if mgr.state.CleanRebootCount != 1 || mgr.state.OutageCount != 0 {
		t.Fatalf("unexpected clean reboot state: %+v", mgr.state)
	}

	// 4. Boot ID change without clean shutdown triggers power_outage.
	_ = os.WriteFile(bootFile, []byte("boot-3\n"), 0600)
	ev := mgr.initBootState(time.Unix(2000, 0), "")
	if ev == nil || ev.Type != "power_outage" {
		t.Fatalf("expected power_outage event, got %+v", ev)
	}
	if mgr.state.OutageCount != 1 || !mgr.state.UnackedOutage {
		t.Fatalf("expected OutageCount=1 & UnackedOutage=true, got %+v", mgr.state)
	}

	// 5. Kernel pstore crash log triggers kernel_crash.
	_ = os.WriteFile(filepath.Join(pstoreDir, "dmesg-ramoops-0"), []byte("oops"), 0600)
	_ = os.WriteFile(bootFile, []byte("boot-4\n"), 0600)
	ev = mgr.initBootState(time.Unix(2500, 0), "")
	if ev == nil || ev.Type != "kernel_crash" {
		t.Fatalf("expected kernel_crash event, got %+v", ev)
	}
}

func TestHardwareHealthScoring(t *testing.T) {
	now := int64(10000)
	clean := computeHardwareHealth(powerState{}, 4, nil, usbFaultSummary{}, 52.0, false, 2, 3, now)
	if clean.Score != 100 || clean.Grade != "OPTIMAL" {
		t.Fatalf("expected 100 OPTIMAL, got %d %s", clean.Score, clean.Grade)
	}
	outage := powerState{
		UnackedOutage: true,
		Events:        []powerEvent{{TS: now - 300, Type: "power_outage"}},
	}
	bad := computeHardwareHealth(
		outage,
		4,
		[]railAnomaly{{Name: "fixed_3p3", Volts: 2.6, Reason: "low"}},
		usbFaultSummary{OverCurrent: true, ErrorCount: 1},
		88.0,
		true,
		2,
		3,
		now,
	)
	if bad.Grade != "CRITICAL" || bad.Score >= 50 {
		t.Fatalf("expected CRITICAL <50, got %d %s", bad.Score, bad.Grade)
	}
}

func TestRailToleranceAndUSBFaultScan(t *testing.T) {
	if ok, _ := checkRailTolerance("fixed_3p3", 3.3, "enabled"); !ok {
		t.Fatal("expected 3.3V nominal")
	}
	if ok, _ := checkRailTolerance("fixed_3p3", 2.7, "enabled"); ok {
		t.Fatal("expected 2.7V fault on 3.3V rail")
	}
	if ok, _ := checkRailTolerance("fixed-5V", 5.0, "enabled"); !ok {
		t.Fatal("expected 5.0V nominal")
	}
	faults := scanUSBFaultsFromDmesg("[10.2] usb 1-1-port1: over-current change #1\n[12.0] usb 1-1: error -71")
	if !faults.OverCurrent || faults.ErrorCount != 2 {
		t.Fatalf("unexpected faults: %+v", faults)
	}
	clean := scanUSBFaultsFromDmesg("[1.3] mtk-wdt 1001c000.watchdog: Watchdog enabled")
	if clean.OverCurrent || clean.ErrorCount != 0 {
		t.Fatalf("expected clean dmesg, got %+v", clean)
	}
	if parseUSBPowerMA("896mA") != 896 || parseUSBPowerMA("0mA") != 0 {
		t.Fatal("parseUSBPowerMA failed")
	}
}
