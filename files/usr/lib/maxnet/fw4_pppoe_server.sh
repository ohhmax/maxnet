#!/bin/sh
# ==============================================================================
# MAXNET Router OS — fw4_pppoe_server
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Manage nftables firewall rules for MAXNET PPPoE Server subscribers (ppp*, excluding pppoe-wan).
CONF_SERVER="/etc/pppoe-server.json"
COMMENT_TAG="maxnet-pppoe-srv"

cleanup_rules() {
    local chain h
    for chain in input forward; do
        for h in $(nft -a list chain inet fw4 "$chain" 2>/dev/null | awk -v tag="$COMMENT_TAG" '$0 ~ tag {print $NF}'); do
            nft delete rule inet fw4 "$chain" handle "$h" 2>/dev/null || true
        done
    done
    nft delete chain inet fw4 pppoe_srv_in 2>/dev/null || true
    nft delete chain inet fw4 pppoe_srv_fwd 2>/dev/null || true
    nft delete chain inet fw4 pppoe_srv_mangle 2>/dev/null || true
}

cleanup_rules

ENABLED="false"
if [ -f "$CONF_SERVER" ] && command -v jq >/dev/null 2>&1; then
    ENABLED=$(jq -r '.server_enabled // false' "$CONF_SERVER" 2>/dev/null || echo "false")
fi
[ "$ENABLED" = "true" ] || exit 0
command -v nft >/dev/null 2>&1 || exit 0

nft -f - >/dev/null 2>&1 <<EOF_PPPOE
add chain inet fw4 pppoe_srv_in
flush chain inet fw4 pppoe_srv_in
add rule inet fw4 pppoe_srv_in ct state established,related accept
add rule inet fw4 pppoe_srv_in meta l4proto { icmp, ipv6-icmp } accept
add rule inet fw4 pppoe_srv_in udp dport { 53, 67, 68, 546, 547 } accept
add rule inet fw4 pppoe_srv_in tcp dport 53 accept
add rule inet fw4 pppoe_srv_in counter drop comment "$COMMENT_TAG: block subscriber mgmt access"

add chain inet fw4 pppoe_srv_fwd
flush chain inet fw4 pppoe_srv_fwd
add rule inet fw4 pppoe_srv_fwd ct state established,related accept
add rule inet fw4 pppoe_srv_fwd iifname "ppp*" iifname != "pppoe-*" oifname { "br-lan", "ppp*", "tailscale*", "usb*", "phy*-sta*", "wlan*", "wg*", "tun*" } counter drop comment "$COMMENT_TAG: isolate subscriber from LAN/VPN/non-WAN"
add rule inet fw4 pppoe_srv_fwd iifname "ppp*" iifname != "pppoe-*" ip daddr { 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, 169.254.0.0/16 } counter drop comment "$COMMENT_TAG: block subscriber RFC1918/CGNAT/link-local"
add rule inet fw4 pppoe_srv_fwd iifname "ppp*" iifname != "pppoe-*" ip6 daddr fc00::/7 counter drop comment "$COMMENT_TAG: isolate subscriber from ULA"
add rule inet fw4 pppoe_srv_fwd iifname "ppp*" iifname != "pppoe-*" counter accept comment "$COMMENT_TAG: subscriber WAN egress"
add rule inet fw4 pppoe_srv_fwd oifname "ppp*" oifname != "pppoe-*" counter drop comment "$COMMENT_TAG: block unsolicited inbound to subscriber"

add chain inet fw4 pppoe_srv_mangle { type filter hook forward priority mangle; policy accept; }
flush chain inet fw4 pppoe_srv_mangle
add rule inet fw4 pppoe_srv_mangle iifname "ppp*" iifname != "pppoe-*" tcp flags & (syn | rst) == syn tcp option maxseg size set rt mtu comment "$COMMENT_TAG: clamp subscriber ingress MSS"
add rule inet fw4 pppoe_srv_mangle oifname "ppp*" oifname != "pppoe-*" tcp flags & (syn | rst) == syn tcp option maxseg size set rt mtu comment "$COMMENT_TAG: clamp subscriber egress MSS"
EOF_PPPOE

IN_POS=$(nft -a list chain inet fw4 input 2>/dev/null | awk '/jump handle_reject/{print $NF; exit}')
if [ -n "$IN_POS" ]; then
    nft insert rule inet fw4 input position "$IN_POS" iifname "ppp*" iifname != "pppoe-*" jump pppoe_srv_in comment "\"$COMMENT_TAG\"" 2>/dev/null || true
else
    nft add rule inet fw4 input iifname "ppp*" iifname != "pppoe-*" jump pppoe_srv_in comment "\"$COMMENT_TAG\"" 2>/dev/null || true
fi

FWD_POS=$(nft -a list chain inet fw4 forward 2>/dev/null | awk '/jump handle_reject/{print $NF; exit}')
if [ -n "$FWD_POS" ]; then
    nft insert rule inet fw4 forward position "$FWD_POS" iifname "ppp*" iifname != "pppoe-*" jump pppoe_srv_fwd comment "\"$COMMENT_TAG\"" 2>/dev/null || true
    nft insert rule inet fw4 forward position "$FWD_POS" oifname "ppp*" oifname != "pppoe-*" jump pppoe_srv_fwd comment "\"$COMMENT_TAG\"" 2>/dev/null || true
else
    nft add rule inet fw4 forward iifname "ppp*" iifname != "pppoe-*" jump pppoe_srv_fwd comment "\"$COMMENT_TAG\"" 2>/dev/null || true
    nft add rule inet fw4 forward oifname "ppp*" oifname != "pppoe-*" jump pppoe_srv_fwd comment "\"$COMMENT_TAG\"" 2>/dev/null || true
fi

exit 0
