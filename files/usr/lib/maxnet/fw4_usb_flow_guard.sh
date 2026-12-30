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

EXCL_SET='"usb*", "ncm*", "rndis*", "wwan*", "464-*"'
STA_LIST=""
if command -v iw >/dev/null 2>&1; then
    for _sif in $(iw dev 2>/dev/null | awk '/Interface/{i=$2} /type managed/{if(i!=""){print i; i=""}}'); do
        case "$_sif" in
            ''|*[!a-zA-Z0-9_.-]*) continue ;;
        esac
        EXCL_SET="${EXCL_SET}, \"${_sif}\""
        STA_LIST="${STA_LIST} ${_sif}"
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
    case "$CUR_RULE" in
        *'"464-*"'*) ;;
        *) NEED_REPLACE=1 ;;
    esac
    for _sif in $STA_LIST; do
        case "$CUR_RULE" in
            *"\"${_sif}\""*) ;;
            *) NEED_REPLACE=1; break ;;
        esac
    done
    if [ "$NEED_REPLACE" -eq 1 ]; then
        nft replace rule inet fw4 forward handle "$HANDLE" iifname != "{ ${EXCL_SET} }" oifname != "{ ${EXCL_SET} }" meta l4proto "{ tcp, udp }" flow add @ft 2>/dev/null || true
    fi
fi
exit 0
