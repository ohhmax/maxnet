#!/bin/sh
# ==============================================================================
# MAXNET Router OS — fw4_ipv6_p2p
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Keep global IPv6 (2000::/3) native end-to-end without NAT66 so LAN clients
# keep their true public IPv6 address and 1:1 port mapping for P2P, while still
# providing NAT66 fallback strictly for private ULA (fc00::/7) traffic.
command -v nft >/dev/null 2>&1 || exit 0
command -v uci >/dev/null 2>&1 || exit 0

WAN_Z=$(uci -q show firewall 2>/dev/null | sed -n "s/^firewall\.\([^.=]*\)\.name='wan'$/\1/p" | head -n 1)
[ -n "$WAN_Z" ] || WAN_Z="@zone[1]"
MASQ6_CFG=$(uci -q get "firewall.${WAN_Z}.masq6" 2>/dev/null || echo 0)
[ "$MASQ6_CFG" = "1" ] && exit 0

if nft list chain inet fw4 srcnat_wan >/dev/null 2>&1; then
    if ! nft list chain inet fw4 srcnat_wan 2>/dev/null | grep -q 'ip6 saddr fc00::/7'; then
        nft add rule inet fw4 srcnat_wan ip6 saddr fc00::/7 counter masquerade comment "\"!maxnet: ULA-only NAT66 fallback\"" 2>/dev/null || true
    fi
fi
exit 0
