#!/bin/sh
# ==============================================================================
# MAXNET Router OS — trafficd
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Maxnet Gateway Persistent Traffic & 30-Day Device History Daemon
# OpenWrt procd lacks oom_score_adj; drop inherited -500/-1000 before spawning awk child.
echo 100 > "/proc/$$/oom_score_adj" 2>/dev/null || true

. /usr/lib/maxnet/net_helpers.sh 2>/dev/null || exit 1

PERSIST_TSV="/etc/traffic_totals.tsv"
PERSIST_JSON="/etc/traffic_stats.json"
LIFETIME_JSON="/etc/traffic_lifetime.json"
PERSIST_HIST="/etc/device_history_30d.json"

LIVE_TSV="/tmp/traffic_totals.tsv"
LIVE_JSON="/tmp/traffic_stats.json"
LIVE_HIST="/tmp/device_history_30d.json"

# Pre-populate tmp files from persistent storage if available
[ -s "$PERSIST_JSON" ] && [ ! -s "$LIVE_JSON" ] && cp -f "$PERSIST_JSON" "$LIVE_JSON"
[ -s "$PERSIST_TSV" ] && [ ! -s "$LIVE_TSV" ] && cp -f "$PERSIST_TSV" "$LIVE_TSV"
[ -s "$PERSIST_HIST" ] && [ ! -s "$LIVE_HIST" ] && cp -f "$PERSIST_HIST" "$LIVE_HIST"

# Initialize lifetime traffic if not present
if [ ! -f "$LIFETIME_JSON" ]; then
    WAN_R=0
    WAN_T=0
    if [ -f "$PERSIST_JSON" ]; then
        R=$(jq -r '.wan.rx_bytes // 0' "$PERSIST_JSON" 2>/dev/null)
        T=$(jq -r '.wan.tx_bytes // 0' "$PERSIST_JSON" 2>/dev/null)
        [ "$R" -gt 0 ] 2>/dev/null && WAN_R=$R
        [ "$T" -gt 0 ] 2>/dev/null && WAN_T=$T
    fi
    cat << EOF > "$LIFETIME_JSON"
{
  "lifetime_rx_bytes": $WAN_R,
  "lifetime_tx_bytes": $WAN_T,
  "lifetime_total_bytes": $(($WAN_R + $WAN_T)),
  "created_at": $(date +%s),
  "last_updated": $(date +%s)
}
EOF
fi

AWK_PID=""
save_and_exit() {
    trap - EXIT TERM INT HUP QUIT
    if [ -n "$AWK_PID" ] && kill -0 "$AWK_PID" 2>/dev/null; then
        kill -TERM "$AWK_PID" 2>/dev/null || true
        wait "$AWK_PID" 2>/dev/null || true
    fi
    [ -s "$LIVE_TSV" ] && cp -f "$LIVE_TSV" "${PERSIST_TSV}.tmp.$$" && mv -f "${PERSIST_TSV}.tmp.$$" "$PERSIST_TSV"
    [ -s "$LIVE_JSON" ] && cp -f "$LIVE_JSON" "${PERSIST_JSON}.tmp.$$" && mv -f "${PERSIST_JSON}.tmp.$$" "$PERSIST_JSON"
    [ -s "$LIVE_HIST" ] && cp -f "$LIVE_HIST" "${PERSIST_HIST}.tmp.$$" && mv -f "${PERSIST_HIST}.tmp.$$" "$PERSIST_HIST"
    sync
    exit 0
}

trap 'save_and_exit' TERM INT HUP QUIT EXIT

# Wait briefly at boot for br-lan DHCP IP and bridge port membership (e.g. mesh_node/ap/bridge)
_WAIT_TRIES=0
while [ "$_WAIT_TRIES" -lt 15 ]; do
    _LIVE_BR_IP=$(ip -4 a show dev br-lan 2>/dev/null | awk '/inet / && $2 !~ /^10\.0\.0\.254\// {print $2; exit}')
    [ -z "$_LIVE_BR_IP" ] && [ -s /tmp/maxnet_repeater_active_ip ] && _LIVE_BR_IP=$(tr -d '[:space:]' < /tmp/maxnet_repeater_active_ip 2>/dev/null)
    _LIVE_BR_PORTS=$(get_bridge_port_map br-lan)
    [ -n "$_LIVE_BR_IP" ] && [ -n "$_LIVE_BR_PORTS" ] && break
    sleep 1
    _WAIT_TRIES=$((_WAIT_TRIES + 1))
done

LAN_IP=$(get_runtime_lan_ip)
BR_PORT_MAP=$(get_bridge_port_map br-lan)

awk -v lan_ip="$LAN_IP" -v br_port_map="$BR_PORT_MAP" \
    -f /usr/lib/maxnet/conntrack_common.awk \
    -f /usr/lib/maxnet/trafficd_loop.awk &
AWK_PID=$!
wait "$AWK_PID"
save_and_exit
