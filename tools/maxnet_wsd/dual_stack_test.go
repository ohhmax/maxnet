// MAXNET Router OS — Dual-Stack Listener Test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"fmt"
	"net"
	"testing"
	"time"
)

func TestListenDualStackBothFamilies(t *testing.T) {
	ln, err := listenDualStack(":0")
	if err != nil {
		t.Fatalf("listenDualStack failed: %v", err)
	}
	defer ln.Close()
	_, port, err := net.SplitHostPort(ln.Addr().String())
	if err != nil {
		t.Fatalf("SplitHostPort: %v", err)
	}
	done := make(chan int, 1)
	go func() {
		cnt := 0
		for cnt < 2 {
			c, aErr := ln.Accept()
			if aErr != nil {
				break
			}
			_ = c.Close()
			cnt++
		}
		done <- cnt
	}()
	c4, err := net.DialTimeout("tcp4", fmt.Sprintf("127.0.0.1:%s", port), 2*time.Second)
	if err != nil {
		t.Fatalf("tcp4 dial failed: %v", err)
	}
	_ = c4.Close()
	c6, err := net.DialTimeout("tcp6", fmt.Sprintf("[::1]:%s", port), 2*time.Second)
	if err != nil {
		t.Fatalf("tcp6 dial failed: %v", err)
	}
	_ = c6.Close()
	select {
	case n := <-done:
		if n != 2 {
			t.Fatalf("expected 2 accepted conns (v4+v6), got %d", n)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timeout waiting for dual-stack accepts")
	}
}

func TestListenDualStackExplicitLoopback(t *testing.T) {
	ln, err := listenDualStack("127.0.0.1:0")
	if err != nil {
		t.Fatalf("listenDualStack loopback failed: %v", err)
	}
	defer ln.Close()
	c, err := net.DialTimeout("tcp4", ln.Addr().String(), 2*time.Second)
	if err != nil {
		t.Fatalf("loopback dial failed: %v", err)
	}
	_ = c.Close()
}
