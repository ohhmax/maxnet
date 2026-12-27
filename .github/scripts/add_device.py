#!/usr/bin/env python3
"""Appends Qualcomm IPQ95xx JioRouter AX6000 device profiles to ipq95xx.mk idempotently.
Supports JIDU6811, JIDU6911, JIDU6711, JIDU6611, JIDU6411, JIDU6111 (and skips any profile already
defined upstream in OpenWrt main after commit cc279f0e).
"""
import sys

mk = sys.argv[1]

with open(mk, 'r') as f:
    existing = f.read()

profiles = [
    ("jiorouter_ax6000-jidu6j11", """define Device/jiorouter_ax6000-jidu6j11
\t$(call Device/FitImage)
\t$(call Device/UbiFit)
\tDEVICE_VENDOR := JioRouter
\tDEVICE_MODEL := AX6000
\tSOC := ipq9554
\tBLOCKSIZE := 128k
\tPAGESIZE := 2048
\tSUPPORTED_DEVICES := $(1)
\tDEVICE_PACKAGES := uboot-envtools kmod-leds-gpio kmod-gpio-button-hotplug \\
\t\tkmod-qcom-ppe kmod-usb3 kmod-usb-dwc3 kmod-usb-dwc3-qcom \\
\t\tuhttpd
endef"""),
    ("jiorouter_ax6000-jidu6j11-6811", """define Device/jiorouter_ax6000-jidu6j11-6811
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VARIANT := JIDU6J11-6811
\tDEVICE_DTS := ipq9554-jiorouter-ax6000-jidu6j11-6811
\tSUPPORTED_DEVICES := jiorouter,ax6000-jidu6j11-6811 jio,jidu6811
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j11-6811"""),
    ("jiorouter_ax6000-jidu6j11-6911", """define Device/jiorouter_ax6000-jidu6j11-6911
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VARIANT := JIDU6J11-6911
\tDEVICE_DTS := ipq9554-jiorouter-ax6000-jidu6j11-6911
\tSUPPORTED_DEVICES := jiorouter,ax6000-jidu6j11-6911 jio,jidu6911
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j11-6911"""),
    ("jiorouter_ax6000-jidu6j11-6711", """define Device/jiorouter_ax6000-jidu6j11-6711
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VARIANT := JIDU6J11-6711
\tDEVICE_DTS := ipq9554-jiorouter-ax6000-jidu6j11-6711
\tSUPPORTED_DEVICES := jiorouter,ax6000-jidu6j11-6711 jio,jidu6711
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j11-6711"""),
    ("jiorouter_ax6000-jidu6j11-6611", """define Device/jiorouter_ax6000-jidu6j11-6611
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VARIANT := JIDU6J11-6611
\tDEVICE_DTS := ipq9554-jiorouter-ax6000-jidu6j11-6611
\tSUPPORTED_DEVICES := jiorouter,ax6000-jidu6j11-6611 jio,jidu6611
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j11-6611"""),
    ("jiorouter_ax6000-jidu6j11-6411", """define Device/jiorouter_ax6000-jidu6j11-6411
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VARIANT := JIDU6J11-6411
\tDEVICE_DTS := ipq9554-jiorouter-ax6000-jidu6j11-6411
\tSUPPORTED_DEVICES := jiorouter,ax6000-jidu6j11-6411 jio,jidu6411
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j11-6411"""),
    ("jiorouter_ax6000-jidu6j11-6111", """define Device/jiorouter_ax6000-jidu6j11-6111
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VARIANT := JIDU6J11-6111
\tDEVICE_DTS := ipq9554-jiorouter-ax6000-jidu6j11-6111
\tSUPPORTED_DEVICES := jiorouter,ax6000-jidu6j11-6111 jio,jidu6111
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j11-6111"""),
    ("jio_jidu6811", """define Device/jio_jidu6811
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VENDOR := Jio
\tDEVICE_MODEL := JIDU6811
\tDEVICE_DTS := ipq9574-jidu6811
\tSUPPORTED_DEVICES := jio,jidu6811 jiorouter,ax6000-jidu6j11-6811
endef
TARGET_DEVICES += jio_jidu6811"""),
    ("jio_jidu6911", """define Device/jio_jidu6911
\t$(call Device/jiorouter_ax6000-jidu6j11)
\tDEVICE_VENDOR := Jio
\tDEVICE_MODEL := JIDU6911
\tDEVICE_DTS := ipq9574-jidu6911
\tSUPPORTED_DEVICES := jio,jidu6911 jiorouter,ax6000-jidu6j11-6911
endef
TARGET_DEVICES += jio_jidu6911"""),
]

import re
added = []
parts = []
for dev_id, body in profiles:
    if not re.search(rf"^define Device/{re.escape(dev_id)}(?:\s|$)", existing, flags=re.MULTILINE):
        parts.append(body)
        added.append(dev_id)

if parts:
    with open(mk, 'w') as f:
        f.write(existing.rstrip() + "\n\n" + "\n\n".join(parts) + "\n")

print(f"Qualcomm IPQ95xx profiles added={len(added)} ({', '.join(added) if added else 'none'}) to {mk}")
