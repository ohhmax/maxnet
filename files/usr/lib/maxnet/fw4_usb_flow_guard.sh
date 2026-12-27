#!/bin/sh
# ==============================================================================
# MAXNET Router OS — fw4_usb_flow_guard
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Keep USB tethering & Wi-Fi STA uplinks (usb*, ncm*, rndis*, wwan*, live managed STA interfaces)
# out of nftables flowtable so carrier TTL/HopLimit=65, cellular MSS clamping, and multi-WAN marks apply,
# while keeping full hardware/software flow offloading on Ethernet and AP Wi-Fi interfaces.
HANDLE=$(nft -a list chain inet fw4 forward 2>/dev/null | awk '/flow (offload|add) @ft/{print $NF; exit}')
[ -n "$HANDLE" ] || exit 0

EXCL_SET='"usb*", "ncm*", "rndis*", "wwan*"'
STA_CHECK=""
if command -v iw >/dev/null 2>&1; then
    for _sif in $(iw dev 2>/dev/null | awk '/Interface/{i=$2} /type managed/{print i}'); do
        case "$_sif" in
            ''|*[!a-zA-Z0-9_.-]*) continue ;;
        esac
        EXCL_SET="${EXCL_SET}, \"${_sif}\""
        [ -z "$STA_CHECK" ] && STA_CHECK="$_sif"
    done
fi

CUR_RULE=$(nft list chain inet fw4 forward 2>/dev/null | awk '/flow (offload|add) @ft/{print; exit}')
if [ -n "$CUR_RULE" ]; then
    NEED_REPLACE=0
    case "$CUR_RULE" in
        *'"phy*-sta*"'*) NEED_REPLACE=1 ;;
        *'"usb*"'*) ;;
        *) NEED_REPLACE=1 ;;
    esac
    if [ -n "$STA_CHECK" ]; then
        case "$CUR_RULE" in
            *"\"${STA_CHECK}\""*) ;;
            *) NEED_REPLACE=1 ;;
        esac
    fi
    if [ "$NEED_REPLACE" -eq 1 ]; then
        nft replace rule inet fw4 forward handle "$HANDLE" iifname != "{ ${EXCL_SET} }" oifname != "{ ${EXCL_SET} }" meta l4proto "{ tcp, udp }" flow add @ft 2>/dev/null || true
    fi
fi
exit 0
