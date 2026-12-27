#!/bin/sh

do_extract_ath11k_caldata() {
	grep -q 'qcom,ipq' /proc/device-tree/compatible 2>/dev/null || return 0
	. /lib/functions.sh

	local art=""
	if command -v find_mtd_chardev >/dev/null 2>&1; then
		art=$(find_mtd_chardev "0:ART")
	fi
	[ -z "$art" ] && [ -c /dev/mtd20ro ] && art="/dev/mtd20ro"
	[ -z "$art" ] && [ -e /dev/mtd20 ] && art="/dev/mtd20"
	[ -z "$art" ] && return 0

	mkdir -p /lib/firmware/ath11k/IPQ9574/hw1.0
	mkdir -p /lib/firmware/ath11k/QCN9074/hw1.0

	# 2.4 GHz IPQ9574 AHB calibration data at offset 0x1000 (128 KB)
	if [ ! -s /lib/firmware/ath11k/IPQ9574/hw1.0/cal-ahb-c000000.wifi.bin ]; then
		dd if=$art of=/lib/firmware/ath11k/IPQ9574/hw1.0/cal-ahb-c000000.wifi.bin bs=4096 skip=1 count=32 2>/dev/null
	fi

	# 5 GHz QCN9074 PCIe calibration data at offset 0x4c000 (128 KB)
	if [ ! -s /lib/firmware/ath11k/QCN9074/hw1.0/cal-pci-0001:01:00.0.bin ]; then
		dd if=$art of=/lib/firmware/ath11k/QCN9074/hw1.0/cal-pci-0001:01:00.0.bin bs=4096 skip=76 count=32 2>/dev/null
	fi

	# Create variant aliases for all board naming conventions
	for b in "jio,jidu6911" "jio,jidu6811" "jio,jidu6711" "jio,jidu6611" "jio,jidu6411" "jio,jidu6111" \
	         "jiorouter,ax6000-jidu6j11-6911" "jiorouter,ax6000-jidu6j11-6811" \
	         "jiorouter,ax6000-jidu6j11-6711" "jiorouter,ax6000-jidu6j11-6611" \
	         "jiorouter,ax6000-jidu6j11-6411" "jiorouter,ax6000-jidu6j11-6111" \
	         "JIDU6J11-6911" "JIDU6J11-6811" "JIDU6J11-6711" \
	         "JIDU6J11-6611" "JIDU6J11-6411" "JIDU6J11-6111"; do
		ln -sf cal-ahb-c000000.wifi.bin "/lib/firmware/ath11k/IPQ9574/hw1.0/cal-ahb-c000000.wifi-${b}.bin" 2>/dev/null || true
		ln -sf cal-pci-0001:01:00.0.bin "/lib/firmware/ath11k/QCN9074/hw1.0/cal-pci-0001:01:00.0-${b}.bin" 2>/dev/null || true
	done

	# Prefer unit-specific 0:BDF blobs when present; retain bundled board.bin only as fallback
	local bdf=""
	if command -v find_mtd_part >/dev/null 2>&1; then
		bdf=$(find_mtd_part "0:BDF")
	fi
	[ -z "$bdf" ] && [ -b /dev/mtdblock26 ] && bdf="/dev/mtdblock26"
	if [ -n "$bdf" ]; then
		mkdir -p /tmp/bdf_mnt
		if mount -t squashfs -o ro "$bdf" /tmp/bdf_mnt 2>/dev/null; then
			if [ -s /tmp/bdf_mnt/IPQ9574/bdwlan.b30 ] && ! cmp -s /tmp/bdf_mnt/IPQ9574/bdwlan.b30 /lib/firmware/ath11k/IPQ9574/hw1.0/board.bin; then
				cp -f /tmp/bdf_mnt/IPQ9574/bdwlan.b30 /lib/firmware/ath11k/IPQ9574/hw1.0/board.bin 2>/dev/null || true
			fi
			if [ -s /tmp/bdf_mnt/qcn9000/bdwlan.bb7 ] && ! cmp -s /tmp/bdf_mnt/qcn9000/bdwlan.bb7 /lib/firmware/ath11k/QCN9074/hw1.0/board.bin; then
				cp -f /tmp/bdf_mnt/qcn9000/bdwlan.bb7 /lib/firmware/ath11k/QCN9074/hw1.0/board.bin 2>/dev/null || true
			fi
			umount /tmp/bdf_mnt 2>/dev/null || true
		fi
		rmdir /tmp/bdf_mnt 2>/dev/null || true
	fi

	# Mirror board.bin safely between IPQ9574 and ath11k/IPQ9574/hw1.0 only when absent or changed
	mkdir -p /lib/firmware/IPQ9574
	if [ -f /lib/firmware/ath11k/IPQ9574/hw1.0/board.bin ]; then
		cmp -s /lib/firmware/ath11k/IPQ9574/hw1.0/board.bin /lib/firmware/IPQ9574/board.bin 2>/dev/null || \
			cp -f /lib/firmware/ath11k/IPQ9574/hw1.0/board.bin /lib/firmware/IPQ9574/board.bin 2>/dev/null || true
	elif [ -f /lib/firmware/IPQ9574/board.bin ]; then
		cp -f /lib/firmware/IPQ9574/board.bin /lib/firmware/ath11k/IPQ9574/hw1.0/board.bin 2>/dev/null || true
	fi

	# Link DSP/M3 firmware files from /lib/firmware/IPQ9574 into hw1.0 if not already present
	if [ -d /lib/firmware/IPQ9574 ]; then
		for f in /lib/firmware/IPQ9574/q6_fw.* /lib/firmware/IPQ9574/m3_fw.*; do
			[ -f "$f" ] && [ ! -e "/lib/firmware/ath11k/IPQ9574/hw1.0/$(basename "$f")" ] && ln -sf "$f" "/lib/firmware/ath11k/IPQ9574/hw1.0/$(basename "$f")" 2>/dev/null || true
		done
	fi
}

type boot_hook_add >/dev/null 2>&1 && boot_hook_add preinit_main do_extract_ath11k_caldata
