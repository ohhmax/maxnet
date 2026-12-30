#!/bin/sh
# ==============================================================================
# MAXNET Router OS — multilinkd
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# ==============================================================================
# MAXNET INTELLIGENT MULTI-WAN MANAGEMENT & HEALTH MONITORING DAEMON
# Per-WAN Table-Isolated Multi-Target IPv4/IPv6 Probes | Weighted ECMP | Hysteresis
# ==============================================================================

STATUS_FILE="/tmp/multilink_status.json"
PREV_STATS="/tmp/multilink_prev.tmp"
PREV_CPU_FILE="/tmp/multilink_cpu.tmp"
ACTIVE_SIG_FILE="/tmp/multilink_active_sig.tmp"
STATE_DIR="/tmp/multilink_state"
CFG_CACHE="/tmp/.multilink_cfg.cache"
PIDFILE="/var/run/multilinkd.pid"
PROTO_ALERT_STATE="/tmp/.multilink_proto_alert_state"
[ -r /usr/lib/maxnet/emit_event.sh ] && . /usr/lib/maxnet/emit_event.sh 2>/dev/null || true
[ -r /usr/lib/maxnet/net_helpers.sh ] && . /usr/lib/maxnet/net_helpers.sh 2>/dev/null || true

mkdir -p "$STATE_DIR" 2>/dev/null || true

if [ -f "$PIDFILE" ]; then
    OLD_PID=$(cat "$PIDFILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$OLD_PID" ] && [ -d "/proc/$OLD_PID" ] && [ "$OLD_PID" != "$$" ]; then
        _pcmd=$(tr '\0' ' ' < "/proc/$OLD_PID/cmdline" 2>/dev/null || true)
        case "$_pcmd" in *multilinkd*) exit 0 ;; esac
    fi
fi
echo "$$" > "$PIDFILE"
STOP_REQ=0
_SLP_PID=""
sleep_int() {
    [ "$STOP_REQ" -eq 0 ] || return 0
    sleep "$1" &
    _SLP_PID=$!
    wait "$_SLP_PID" 2>/dev/null || true
    _SLP_PID=""
}
cleanup() {
    STOP_REQ=1
    if [ -n "$_SLP_PID" ]; then
        kill "$_SLP_PID" 2>/dev/null || true
    fi
    rm -f "$PIDFILE"
}
trap 'cleanup; exit 0' INT TERM
trap 'rm -f "$PIDFILE"' EXIT

sysctl -w net.ipv4.fib_multipath_hash_policy=0 >/dev/null 2>&1
sysctl -w net.ipv4.fib_multipath_use_neigh=1 >/dev/null 2>&1
ACTIVE_DEV_FILE="/tmp/multilink_active_dev.tmp"
PEER_TBL_MAP="/tmp/.multilink_peer_tbls"

# Prefer main-table non-default routes before pin rules (60..89) so pinned clients reach LAN/10.200.0.x/Tailscale
if ! ip rule show 2>/dev/null | grep -q 'suppress_prefixlength 0'; then
    ip rule add priority 55 lookup main suppress_prefixlength 0 2>/dev/null || true
fi

is_valid_ipv4() {
    printf '%s' "$1" | awk -F. '
        NF==4 && $0 ~ /^([0-9]{1,3}\.){3}[0-9]{1,3}$/ {
            for(i=1;i<=4;i++) if($i<0 || $i>255) exit 1
            exit 0
        }
        { exit 1 }
    '
}

sync_table_local_routes() {
    local _tid="$1" _own_dev="${2:-}" _line _clean
    [ -n "$_tid" ] || return 0
    ip -4 route show table main 2>/dev/null | while IFS= read -r _line; do
        case "$_line" in
            default\ *|'') continue ;;
        esac
        _clean=$(printf '%s' "$_line" | sed 's/ linkdown//g; s/  */ /g; s/^ //; s/ $//')
        case "$_clean" in
            10.200.0.0/24*|*" dev tailscale"*|*" dev br-lan"*|*" dev lo"*)
                ip -4 route replace $_clean table "$_tid" 2>/dev/null || true
                ;;
            *" proto kernel "*)
                case "$_clean" in
                    *" dev usb"*|*" dev ncm"*|*" dev rndis"*|*" dev 464-"*)
                        if [ -n "$_own_dev" ]; then
                            case "$_clean" in
                                *" dev ${_own_dev}"|*" dev ${_own_dev} "*)
                                    ip -4 route replace $_clean table "$_tid" 2>/dev/null || true
                                    ;;
                            esac
                        fi
                        ;;
                    *)
                        ip -4 route replace $_clean table "$_tid" 2>/dev/null || true
                        ;;
                esac
                ;;
        esac
    done
}

sync_device_wan_pins() {
    local online_v4="$1" idx=0 prio=60 psec mac ip wan_tgt enabled tbl_id active_rules=""
    for psec in $(uci -q show usb_wan 2>/dev/null | sed -n 's/^usb_wan\.\([^.=]*\)=pin$/\1/p'); do
        [ "$prio" -gt 89 ] && break
        enabled=$(uci -q get "usb_wan.${psec}.enabled" 2>/dev/null || echo "1")
        [ "$enabled" = "0" ] && continue
        wan_tgt=$(uci -q get "usb_wan.${psec}.wan" 2>/dev/null || echo "auto")
        [ "$wan_tgt" = "auto" ] || [ -z "$wan_tgt" ] && continue
        case " $online_v4 " in
            *" $wan_tgt "*) ;;
            *) continue ;;
        esac
        ip=$(uci -q get "usb_wan.${psec}.ip" 2>/dev/null || echo "")
        mac=$(uci -q get "usb_wan.${psec}.mac" 2>/dev/null | tr '[:upper:]' '[:lower:]')
        if [ -z "$ip" ] && [ -n "$mac" ] && [ -r /tmp/dhcp.leases ]; then
            ip=$(awk -v m="$mac" 'tolower($2)==m {print $3; exit}' /tmp/dhcp.leases 2>/dev/null)
        fi
        is_valid_ipv4 "$ip" || continue
        tbl_id=$(get_tbl_id "$wan_tgt")
        active_rules="${active_rules} ${prio}:${ip}:${tbl_id}"
        if ! ip rule show 2>/dev/null | grep -E "^${prio}:" | grep -F "from ${ip} " | grep -qE "lookup ${tbl_id}( |$)"; then
            ip rule del priority "$prio" 2>/dev/null || true
            ip rule add from "$ip" table "$tbl_id" priority "$prio" 2>/dev/null || true
        fi
        prio=$((prio + 1))
        idx=$((idx + 1))
    done
    # Remove any rules in 60..89 that are no longer desired (e.g., deleted pin or pinned WAN went down -> auto-fallback to primary!)
    local cur_p
    for cur_p in $(ip rule show 2>/dev/null | awk -F: '$1+0 >= 60 && $1+0 <= 89 {print $1}' | sort -u); do
        case "$active_rules" in
            *" ${cur_p}:"*) ;;
            *) ip rule del priority "$cur_p" 2>/dev/null || true ;;
        esac
    done
}

read_line_val() {
    local _v=""
    if [ -r "$1" ]; then
        IFS= read -r _v < "$1" 2>/dev/null || true
    fi
    printf '%s' "${_v:-${2:-}}"
}

get_speed_type() {
    local dev="$1" usb_spd
    case "$dev" in
        peer_*) echo "peer"; return ;;
        464-*) echo "usb3"; return ;;
        wan|lan[1-4]|pppoe-*) echo "wan"; return ;;
        wwan*|phy*-sta*|wlan*) echo "repeater"; return ;;
    esac
    usb_spd=$(read_line_val "/sys/class/net/$dev/device/../speed" "")
    [ -z "$usb_spd" ] && usb_spd=$(read_line_val "/sys/class/net/$dev/device/speed" "480")
    case "$usb_spd" in ''|*[!0-9]*) usb_spd=480 ;; esac
    if [ "$usb_spd" -ge 5000 ]; then
        echo "usb3"
    elif [ "$usb_spd" -le 12 ]; then
        echo "usb1"
    else
        echo "usb2"
    fi
}

get_usb_speed_mbps() {
    local dev="$1" usb_spd
    case "$dev" in
        peer_*) echo "1000"; return ;;
        464-*) echo "0"; return ;;
        wan|lan[1-4]|pppoe-*) echo "1000"; return ;;
        wwan*|phy*-sta*|wlan*) echo "0"; return ;;
    esac
    usb_spd=$(read_line_val "/sys/class/net/$dev/device/../speed" "")
    [ -z "$usb_spd" ] && usb_spd=$(read_line_val "/sys/class/net/$dev/device/speed" "480")
    case "$usb_spd" in ''|*[!0-9]*) usb_spd=480 ;; esac
    echo "$usb_spd"
}

get_usb_proto_info() {
    # prints "proto|driver|vid_pid"
    local dev="$1" drv="" vid="" pid="" cls="" sub="" proto="Ethernet"
    case "$dev" in
        peer_*) echo "Peer-WAN|br-lan|0000:0000"; return ;;
        464-*) echo "464XLAT|clatd|0000:0000"; return ;;
        wan|lan[1-4]|pppoe-*) echo "Ethernet|dsa|0000:0000"; return ;;
        wwan*|phy*-sta*|wlan*) echo "Wi-Fi|wireless|0000:0000"; return ;;
    esac
    [ -L "/sys/class/net/$dev/device/driver" ] && drv=$(basename "$(readlink "/sys/class/net/$dev/device/driver" 2>/dev/null)" 2>/dev/null)
    vid=$(read_line_val "/sys/class/net/$dev/device/../idVendor" "0000")
    pid=$(read_line_val "/sys/class/net/$dev/device/../idProduct" "0000")
    cls=$(read_line_val "/sys/class/net/$dev/device/bInterfaceClass" "")
    sub=$(read_line_val "/sys/class/net/$dev/device/bInterfaceSubClass" "")
    if [ "$drv" = "cdc_ncm" ] || { [ "$cls" = "02" ] && [ "$sub" = "0d" ]; }; then
        proto="CDC-NCM"
    elif [ "$drv" = "rndis_host" ] || [ "$cls" = "e0" ]; then
        proto="RNDIS"
    elif [ "$drv" = "cdc_ether" ] || { [ "$cls" = "02" ] && [ "$sub" = "06" ]; }; then
        proto="CDC-ECM"
    elif [ "$drv" = "cdc_mbim" ] || [ "$drv" = "qmi_wwan" ]; then
        proto="$drv"
    else
        proto="${drv:-USB}"
    fi
    printf '%s|%s|%s:%s' "$proto" "${drv:-unknown}" "$vid" "$pid"
}

get_dev_model() {
    local dev="$1" prod manuf
    case "$dev" in
        peer_*) echo "Peer Router WAN (${dev#peer_})"; return ;;
        464-*) echo "464XLAT IPv4-over-IPv6 ($dev)"; return ;;
        pppoe-*) echo "PPPoE Broadband WAN ($dev)"; return ;;
        wan) echo "Gigabit Ethernet WAN"; return ;;
        lan[1-4]) echo "Secondary Ethernet WAN ($dev)"; return ;;
        wwan*|phy*-sta*|wlan*) echo "Wi-Fi Repeater WAN ($dev)"; return ;;
    esac
    prod=$(read_line_val "/sys/class/net/$dev/device/../product" "")
    [ -z "$prod" ] && prod=$(read_line_val "/sys/class/net/$dev/device/product" "")
    manuf=$(read_line_val "/sys/class/net/$dev/device/../manufacturer" "")
    [ -z "$manuf" ] && manuf=$(read_line_val "/sys/class/net/$dev/device/manufacturer" "")
    if [ -n "$prod" ]; then
        case "${manuf} ${prod}" in
            "SAMSUNG SAMSUNG_Android"*) echo "Samsung Android" ;;
            *) printf '%s %s\n' "$manuf" "$prod" | sed 's/^ *//; s/ *$//; s/  */ /g' ;;
        esac
    else
        echo "USB Modem ($dev)"
    fi
}

get_gateway() {
    local dev="$1" gw="" ip_addr prefix
    gw=$(ip -4 route show dev "$dev" 2>/dev/null | awk '/default via/ {print $3; exit}')
    [ -n "$gw" ] && { echo "$gw"; return; }
    gw=$(ip -4 route show table all dev "$dev" 2>/dev/null | awk '/default via/ {print $3; exit}')
    [ -n "$gw" ] && { echo "$gw"; return; }
    if [ -f "/var/run/udhcpc-$dev.leases" ]; then
        gw=$(awk -F= '/router/ {print $2; exit}' "/var/run/udhcpc-$dev.leases" 2>/dev/null)
        [ -n "$gw" ] && { echo "$gw"; return; }
    fi
    if [ -z "$UBUS_DUMP" ]; then
        UBUS_DUMP=$(ubus -t 2 call network.interface dump 2>/dev/null || true)
    fi
    if [ -n "$UBUS_DUMP" ]; then
        gw=$(echo "$UBUS_DUMP" | jq -r --arg d "$dev" '.interface[] | select(.device == $d or .l3_device == $d) | (.route[]? | select(.target == "0.0.0.0") | .nexthop) // (.inactive.route[]? | select(.target == "0.0.0.0") | .nexthop) // .data.dhcpserver // empty' 2>/dev/null | head -n 1)
        if [ -n "$gw" ] && [ "$gw" != "null" ]; then
            echo "$gw"; return
        fi
    fi
    ip_addr=$(ip -4 a show dev "$dev" 2>/dev/null | awk '/inet / {print $2}' | awk -F'/' '{print $1}' | head -n 1)
    if [ -n "$ip_addr" ]; then
        prefix=$(echo "$ip_addr" | awk -F. '{print $1"."$2"."$3}')
        if [ "$prefix" = "192.168.42" ]; then
            echo "192.168.42.129"; return
        fi
    fi
    echo ""
}

get_tbl_id() {
    case "$1" in
        usb0) echo 100 ;;
        usb1) echo 101 ;;
        usb2) echo 102 ;;
        usb3) echo 103 ;;
        usb4) echo 104 ;;
        usb5) echo 105 ;;
        464-*) echo 106 ;;
        wan)  echo 99 ;;
        pppoe-*) echo 98 ;;
        lan[1-4]) echo 97 ;;
        peer_*)
            local _pv=""
            if [ -r "$PEER_TBL_MAP" ]; then
                _pv=$(awk -F: -v k="$1" '$1==k {print $2; exit}' "$PEER_TBL_MAP" 2>/dev/null || true)
            fi
            case "$_pv" in 11[1-9]) echo "$_pv" ;; *) echo 111 ;; esac
            ;;
        wwan*|phy*-sta*|wlan*) echo 120 ;;
        *) echo 121 ;;
    esac
}

LOCAL_WAN_STATUS_FILE="/tmp/maxnet_local_wan_status.json"
PEER_WANS_FILE="/tmp/maxnet_peer_wans.json"

write_local_wan_status() {
    local now="$1" online="$2" direct="$3" score="$4" dev="$5" ip="$6"
    printf '{"updated_at":%s,"wan_online":%s,"wan_direct":%s,"wan_score":%s,"wan_dev":"%s","wan_ip":"%s"}\n' \
        "$now" "$online" "$direct" "$score" "$dev" "$ip" > "${LOCAL_WAN_STATUS_FILE}.tmp.$$" 2>/dev/null \
        && mv -f "${LOCAL_WAN_STATUS_FILE}.tmp.$$" "$LOCAL_WAN_STATUS_FILE" 2>/dev/null \
        || rm -f "${LOCAL_WAN_STATUS_FILE}.tmp.$$" 2>/dev/null || true
}

publish_satellite_wan_status() {
    local now d iname car ip ok=false direct=false score=0 best_dev="" best_ip=""
    now=$(date +%s 2>/dev/null || echo 0)
    sysctl -w net.ipv4.conf.all.send_redirects=0 >/dev/null 2>&1 || true
    sysctl -w net.ipv4.conf.br-lan.send_redirects=0 >/dev/null 2>&1 || true
    for d in /sys/class/net/usb* /sys/class/net/rndis* /sys/class/net/ncm* /sys/class/net/464-* /sys/class/net/pppoe-* /sys/class/net/wan; do
        [ -d "$d" ] || continue
        iname="${d##*/}"
        [ -d "$d/brport" ] && continue
        car=$(read_line_val "$d/carrier" "0")
        case "$iname" in pppoe-*|464-*) [ "$(read_line_val "$d/operstate" "unknown")" != "down" ] && car="1" ;; esac
        [ "$car" = "1" ] || continue
        ip=$(ip -4 a show dev "$iname" 2>/dev/null | awk '/inet / {split($2,a,"/"); print a[1]; exit}')
        [ -n "$ip" ] || continue
        ip -4 route show dev "$iname" 2>/dev/null | grep -q '^default ' \
            || ip -4 route show table all dev "$iname" 2>/dev/null | grep -q '^default ' \
            || continue
        if ping -c 1 -W 1 -I "$iname" 1.1.1.1 >/dev/null 2>&1 || ping -c 1 -W 1 -I "$iname" 8.8.8.8 >/dev/null 2>&1; then
            ok=true; direct=true; best_dev="$iname"; best_ip="$ip"
            case "$iname" in wan|pppoe-*) score=90 ;; *) score=70 ;; esac
            break
        fi
    done
    write_local_wan_status "$now" "$ok" "$direct" "$score" "$best_dev" "$best_ip"
    # Detached DHCP-client role failsafe: activate 10.253.x.y even when Wi-Fi AP keeps br-lan UP
    if [ "$CUR_OP_MODE" = "mesh_node" ] || [ "$CUR_OP_MODE" = "ap" ] || [ "$CUR_OP_MODE" = "bridge" ]; then
        if [ "$(uci -q get network.lan.proto 2>/dev/null)" = "dhcp" ] && type ensure_lan_failsafe_iface >/dev/null 2>&1; then
            local lan_ip
            lan_ip=$(ubus -t 2 call network.interface.lan status 2>/dev/null | jq -r '.["ipv4-address"][0].address // empty' 2>/dev/null || true)
            if [ -z "$lan_ip" ] || [ "$lan_ip" = "null" ]; then
                ensure_lan_failsafe_iface >/dev/null 2>&1 || true
            elif uci -q get network.lan_failsafe >/dev/null 2>&1; then
                remove_lan_failsafe_iface >/dev/null 2>&1 || true
            fi
        fi
    fi
}

load_usb_wan_cfg() {
    if [ ! -f "$CFG_CACHE" ] || [ /etc/config/usb_wan -nt "$CFG_CACHE" ]; then
        local m pt ptv4 ptv6 pi ft rt cd gr
        m=$(uci -q get usb_wan.global.mode 2>/dev/null || echo "failover")
        pt=$(uci -q get usb_wan.global.ping_target 2>/dev/null || echo "1.1.1.1")
        ptv4=$(uci -q get usb_wan.global.ping_targets_v4 2>/dev/null || echo "$pt 8.8.8.8 9.9.9.9")
        ptv6=$(uci -q get usb_wan.global.ping_targets_v6 2>/dev/null || echo "2606:4700:4700::1111 2001:4860:4860::8888")
        pi=$(uci -q get usb_wan.global.ping_interval 2>/dev/null || echo "15")
        ft=$(uci -q get usb_wan.global.fail_threshold 2>/dev/null || echo "3")
        rt=$(uci -q get usb_wan.global.recover_threshold 2>/dev/null || echo "2")
        cd=$(uci -q get usb_wan.global.cooldown_sec 2>/dev/null || echo "45")
        gr=$(uci -q get usb_wan.global.grace_sec 2>/dev/null || echo "20")
        case "$m" in balanced|failover|broadcast) ;; *) m="failover" ;; esac
        case "$pi" in ''|*[!0-9]*) pi=15 ;; esac
        [ "$pi" -lt 5 ] && pi=5
        [ "$pi" -gt 60 ] && pi=60
        case "$ft" in ''|*[!0-9]*) ft=3 ;; esac
        case "$rt" in ''|*[!0-9]*) rt=2 ;; esac
        case "$cd" in ''|*[!0-9]*) cd=45 ;; esac
        case "$gr" in ''|*[!0-9]*) gr=20 ;; esac
        [ "$ft" -lt 1 ] && ft=1
        [ "$rt" -lt 1 ] && rt=1
        ptv4=$(printf '%s %s' "$pt" "$ptv4" | tr -d '\r\n')
        ptv6=$(printf '%s' "$ptv6" | tr -d '\r\n')
        cat <<EOF > "$CFG_CACHE.tmp"
CFG_MODE=$m
CFG_PING_V4=$ptv4
CFG_PING_V6=$ptv6
CFG_PING_INTERVAL=$pi
CFG_FAIL_TH=$ft
CFG_RECOV_TH=$rt
CFG_COOLDOWN=$cd
CFG_GRACE=$gr
EOF
        mv -f "$CFG_CACHE.tmp" "$CFG_CACHE" 2>/dev/null || true
    fi
    CFG_MODE="failover"; CFG_PING_V4="1.1.1.1 8.8.8.8 9.9.9.9"; CFG_PING_V6="2606:4700:4700::1111 2001:4860:4860::8888"
    CFG_PING_INTERVAL=15; CFG_FAIL_TH=3; CFG_RECOV_TH=2; CFG_COOLDOWN=45; CFG_GRACE=20
    local _ck _cv
    while IFS='=' read -r _ck _cv; do
        [ -n "$_ck" ] || continue
        _cv="${_cv#\"}"; _cv="${_cv%\"}"
        _cv="${_cv#\'}"; _cv="${_cv%\'}"
        case "$_ck" in
            CFG_MODE) CFG_MODE="$_cv" ;;
            CFG_PING_V4) CFG_PING_V4="$_cv" ;;
            CFG_PING_V6) CFG_PING_V6="$_cv" ;;
            CFG_PING_INTERVAL) CFG_PING_INTERVAL="$_cv" ;;
            CFG_FAIL_TH) CFG_FAIL_TH="$_cv" ;;
            CFG_RECOV_TH) CFG_RECOV_TH="$_cv" ;;
            CFG_COOLDOWN) CFG_COOLDOWN="$_cv" ;;
            CFG_GRACE) CFG_GRACE="$_cv" ;;
        esac
    done < "$CFG_CACHE" 2>/dev/null || true
    case "$CFG_MODE" in balanced|failover|broadcast) ;; *) CFG_MODE="failover" ;; esac
    case "${CFG_PING_INTERVAL:-}" in ''|*[!0-9]*) CFG_PING_INTERVAL=15 ;; esac
    [ "$CFG_PING_INTERVAL" -lt 5 ] && CFG_PING_INTERVAL=5
    [ "$CFG_PING_INTERVAL" -gt 60 ] && CFG_PING_INTERVAL=60
    case "${CFG_FAIL_TH:-}" in ''|*[!0-9]*) CFG_FAIL_TH=3 ;; esac
    [ "$CFG_FAIL_TH" -lt 1 ] && CFG_FAIL_TH=1
    case "${CFG_RECOV_TH:-}" in ''|*[!0-9]*) CFG_RECOV_TH=2 ;; esac
    [ "$CFG_RECOV_TH" -lt 1 ] && CFG_RECOV_TH=1
    case "${CFG_COOLDOWN:-}" in ''|*[!0-9]*) CFG_COOLDOWN=45 ;; esac
    case "${CFG_GRACE:-}" in ''|*[!0-9]*) CFG_GRACE=20 ;; esac
    CFG_PING_V4=$(printf '%s\n' $CFG_PING_V4 | awk '/^[a-zA-Z0-9][a-zA-Z0-9.:_-]*$/ && !seen[$0]++' | tr '\n' ' ')
    CFG_PING_V6=$(printf '%s\n' $CFG_PING_V6 | awk '/^[0-9a-fA-F:]+$/ && !seen[$0]++' | tr '\n' ' ')
    [ -z "$CFG_PING_V4" ] && CFG_PING_V4="1.1.1.1 8.8.8.8"
    [ -z "$CFG_PING_V6" ] && CFG_PING_V6="2606:4700:4700::1111 2001:4860:4860::8888"
}

get_iface_uci_cfg() {
    # prints "enabled|weight|metric"
    local iface="$1" en="1" w met safe_id
    safe_id=$(printf '%s' "$iface" | tr -cd 'a-zA-Z0-9_')
    if [ -n "$safe_id" ] && [ "$safe_id" = "$iface" ]; then
        en=$(uci -q get "usb_wan.${safe_id}.enabled" 2>/dev/null || echo "1")
        w=$(uci -q get "usb_wan.${safe_id}.weight" 2>/dev/null || echo "")
        local prio_cfg
        prio_cfg=$(uci -q get "usb_wan.${safe_id}.priority" 2>/dev/null || echo "")
        case "$prio_cfg" in
            ''|*[!0-9]*) met=$(uci -q get "usb_wan.${safe_id}.metric" 2>/dev/null || echo "") ;;
            *)
                [ "$prio_cfg" -lt 1 ] && prio_cfg=1
                [ "$prio_cfg" -gt 99 ] && prio_cfg=99
                met=$((prio_cfg * 10))
                ;;
        esac
    fi
    if [ -z "$met" ]; then
        case "$iface" in
            wan) met=$(uci -q get network.wan.metric 2>/dev/null || echo "10") ;;
            wwan*|phy*-sta*|wlan*) met=$(uci -q get network.wwan.metric 2>/dev/null || echo "20") ;;
            lan[1-4]) met=$(uci -q get network.wan_lan.metric 2>/dev/null || echo "50") ;;
            usb0) met=$(uci -q get network.wan_usb.metric 2>/dev/null || echo "20") ;;
            464-*) met=$(uci -q get network.wan_usb6.metric 2>/dev/null || echo "25") ;;
            usb[1-5]) met=$(uci -q get "network.wan_${iface}.metric" 2>/dev/null || echo "30") ;;
            *) met="120" ;;
        esac
    fi
    if [ -z "$w" ]; then
        case "$iface" in
            wan|usb0) w=50 ;;
            *) w=30 ;;
        esac
    fi
    case "$w" in ''|*[!0-9]*) w=50 ;; esac
    case "$met" in ''|*[!0-9]*) met=100 ;; esac
    [ "$w" -lt 1 ] && w=1
    [ "$w" -gt 100 ] && w=100
    printf '%s|%s|%s' "$en" "$w" "$met"
}

MODE_CACHE="/tmp/.multilink_mode.cache"
CUR_OP_MODE=""
get_cached_op_mode() {
    if [ ! -f "$MODE_CACHE" ] || [ /etc/config/maxnet_mesh -nt "$MODE_CACHE" ]; then
        CUR_OP_MODE=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
        printf '%s\n' "$CUR_OP_MODE" > "$MODE_CACHE.tmp" 2>/dev/null && mv -f "$MODE_CACHE.tmp" "$MODE_CACHE" 2>/dev/null || true
    elif IFS= read -r CUR_OP_MODE < "$MODE_CACHE" 2>/dev/null; then
        :
    else
        CUR_OP_MODE="router"
    fi
}

sample_router_cpu() {
    local b i prev_b=0 prev_i=0 db di tot pct="0.0"
    read -r _ u n s id io irq sirq _ < /proc/stat
    b=$((u + n + s + irq + sirq))
    i=$((id + io))
    if [ -r "$PREV_CPU_FILE" ]; then
        IFS=' ' read -r prev_b prev_i < "$PREV_CPU_FILE" 2>/dev/null || true
    fi
    printf '%s %s\n' "$b" "$i" > "$PREV_CPU_FILE.tmp" 2>/dev/null && mv -f "$PREV_CPU_FILE.tmp" "$PREV_CPU_FILE" 2>/dev/null || true
    db=$((b - ${prev_b:-0})); di=$((i - ${prev_i:-0}))
    tot=$((db + di))
    if [ "$prev_b" -gt 0 ] && [ "$tot" -gt 0 ]; then
        pct=$(awk -v db="$db" -v t="$tot" 'BEGIN{printf "%.1f", (db*100.0)/t}')
    fi
    echo "$pct"
}

apply_single_default_route() {
    local dev="$1" gw="$2" rdev="$2" has_ecmp=0 has_def=0
    rdev="$dev"
    case "$dev" in
        peer_*) rdev="br-lan" ;;
        pppoe-*|ppp*)
            has_ecmp=$(ip -4 route show default 2>/dev/null | grep -c 'nexthop' || true)
            has_def=$(ip -4 route show default dev "$dev" 2>/dev/null | grep -c '^default' || true)
            if [ "${has_ecmp:-0}" -eq 0 ] && [ "${has_def:-0}" -gt 0 ]; then
                return 0
            fi
            ;;
    esac
    if [ -n "$gw" ]; then
        ip route replace default scope global via "$gw" dev "$rdev" 2>/dev/null || true
    else
        case "$rdev" in
            pppoe-*|ppp*|wwan*|wg*|tun*|464-*) ip route replace default scope global dev "$rdev" 2>/dev/null || true ;;
        esac
    fi
}

DNS_CHECK_TICK=0
LAST_DNS_OK=1
while [ "$STOP_REQ" -eq 0 ]; do
    get_cached_op_mode
    if [ "$CUR_OP_MODE" = "repeater" ] || [ "$CUR_OP_MODE" = "ap" ] || [ "$CUR_OP_MODE" = "mesh_node" ] || [ "$CUR_OP_MODE" = "bridge" ]; then
        publish_satellite_wan_status
        sleep_int 15
        continue
    fi
    load_usb_wan_cfg
    NOW=$(date +%s)
    ROUTER_CPU_PCT=$(sample_router_cpu)
    UBUS_DUMP=""
    PREV_TIME=0
    [ -f "$PREV_STATS" ] && IFS=' ' read -r _k PREV_TIME < "$PREV_STATS" 2>/dev/null || true
    case "$PREV_TIME" in ''|*[!0-9]*) PREV_TIME=0 ;; esac
    TIME_DELTA=$((NOW - PREV_TIME))
    [ "$TIME_DELTA" -le 0 ] && TIME_DELTA=1

    # Check DNS resolution health every 3rd cycle (~45s) to cut dnsmasq query spam & jitter
    DNS_CHECK_TICK=$((DNS_CHECK_TICK + 1))
    if [ "$DNS_CHECK_TICK" -eq 1 ] || [ "$LAST_DNS_OK" -eq 0 ] || [ $((DNS_CHECK_TICK % 3)) -eq 0 ]; then
        DNS_OK=0
        if command -v nslookup >/dev/null 2>&1; then
            timeout 2 nslookup one.one.one.one 127.0.0.1 >/dev/null 2>&1 && DNS_OK=1
        else
            DNS_OK=1
        fi
        LAST_DNS_OK="$DNS_OK"
    else
        DNS_OK="$LAST_DNS_OK"
    fi

    CANDIDATE_DEVS=""
    if [ -d "/sys/class/net/wan" ] && [ ! -d "/sys/class/net/wan/brport" ]; then
        if [ "$(uci -q get network.wan.proto 2>/dev/null || echo dhcp)" != "pppoe" ] && ! ip link show pppoe-wan >/dev/null 2>&1; then
            [ "$(read_line_val "/sys/class/net/wan/carrier" "0")" = "1" ] && CANDIDATE_DEVS="wan"
        fi
    fi

    WAN_LAN_CACHE="/tmp/.multilink_wan_lan.cache"
    if [ ! -f "$WAN_LAN_CACHE" ] || [ /etc/config/network -nt "$WAN_LAN_CACHE" ]; then
        wl_dev=$(uci -q get network.wan_lan.device 2>/dev/null || true)
        printf '%s\n' "$wl_dev" > "${WAN_LAN_CACHE}.tmp" 2>/dev/null && mv -f "${WAN_LAN_CACHE}.tmp" "$WAN_LAN_CACHE" 2>/dev/null || true
    else
        IFS= read -r wl_dev < "$WAN_LAN_CACHE" 2>/dev/null || wl_dev=""
    fi
    case "$wl_dev" in
        lan[1-4])
            if [ -d "/sys/class/net/$wl_dev" ] && [ ! -d "/sys/class/net/$wl_dev/brport" ]; then
                [ "$(read_line_val "/sys/class/net/$wl_dev/carrier" "0")" = "1" ] && CANDIDATE_DEVS="$CANDIDATE_DEVS $wl_dev"
            fi
            ;;
    esac

    for d in /sys/class/net/pppoe-* /sys/class/net/usb* /sys/class/net/rndis* /sys/class/net/ncm* /sys/class/net/464-* /sys/class/net/wwan* /sys/class/net/phy*-sta* /sys/class/net/eth*; do
        [ -d "$d" ] || continue
        iname="${d##*/}"
        case "$iname" in
            lan*|br-lan|lo|wan) continue ;;
            # Never treat PPPoE server subscriber interfaces (ppp0, ppp1, ...) as WAN uplinks
            ppp[0-9]*) continue ;;
            eth*)
                [ -d "$d/dsa" ] || [ -d "$d/brport" ] && continue
                case "$(readlink -f "$d/device" 2>/dev/null)" in */usb*) ;; *) continue ;; esac
                ;;
        esac
        case " $CANDIDATE_DEVS " in
            *" $iname "*) continue ;;
        esac
        CANDIDATE_DEVS="$CANDIDATE_DEVS $iname"
    done

    # Parallel Table-Isolated Multi-Target IPv4 + IPv6 Health Probe per WAN interface
    for iface in $CANDIDATE_DEVS; do
        (
            uci_cfg=$(get_iface_uci_cfg "$iface")
            en="${uci_cfg%%|*}"; rest="${uci_cfg#*|}"; cfg_w="${rest%%|*}"; cfg_met="${rest#*|}"
            carrier=$(read_line_val "/sys/class/net/$iface/carrier" "0")
            case "$iface" in
                pppoe-*|ppp*|464-*)
                    oper=$(read_line_val "/sys/class/net/$iface/operstate" "unknown")
                    [ "$oper" = "up" ] || [ "$oper" = "unknown" ] && carrier="1"
                    ;;
            esac
            ip_addr=$(ip -4 a show dev "$iface" 2>/dev/null | awk '/inet / {split($2,a,"/"); print a[1]; exit}')
            gw=$(get_gateway "$iface")
            [ -z "$gw" ] && gw=$(ip -4 a show dev "$iface" 2>/dev/null | awk '/peer / {for (i=1;i<=NF;i++) if ($i=="peer") {split($(i+1),a,"/"); print a[1]; exit}}')
            ip6_addr=$(ip -6 -o addr show dev "$iface" scope global 2>/dev/null | awk '{split($4,a,"/"); if (a[1] !~ /^fe80:/) {print a[1]; exit}}')

            tbl_id=$(get_tbl_id "$iface")
            health_v4="0"; health_v6="0"; dhcp_st="unbound"
            lat_ms="0.0"; jit_ms="0.0"; loss_pct="100"; reason="ok"

            if [ "$en" = "0" ]; then
                reason="disabled"
            elif [ "$carrier" != "1" ]; then
                reason="no_carrier"
            elif [ -z "$ip_addr" ] && [ -z "$ip6_addr" ]; then
                reason="no_dhcp"
            fi

            if [ -n "$ip_addr" ]; then
                case "$iface" in
                    pppoe-*|ppp*) dhcp_st="ppp" ;;
                    *)
                        [ -f "/var/run/udhcpc-$iface.pid" ] && dhcp_st="bound" || dhcp_st="static"
                        ;;
                esac
            fi

            # Maintain per-WAN isolated table & rule for IPv4
            if [ "$en" != "0" ] && [ "$carrier" = "1" ] && [ -n "$ip_addr" ] && [ -n "$gw" ]; then
                ip route replace default via "$gw" dev "$iface" table "$tbl_id" 2>/dev/null || true
                sync_table_local_routes "$tbl_id" "$iface"
                stale_rules=$(ip rule show 2>/dev/null | awk -v p="${tbl_id}:" -v ip="$ip_addr" -v t="$tbl_id" '$1 == p && $0 ~ ("lookup " t "$") { for (i=1;i<=NF;i++) if ($i=="from" && $(i+1)!=ip) print $(i+1) }')
                for _sip in $stale_rules; do
                    ip rule del from "$_sip" table "$tbl_id" priority "$tbl_id" 2>/dev/null || true
                done
                if ! ip rule show 2>/dev/null | grep -F "from ${ip_addr} " | grep -qE "lookup ${tbl_id}( |$)"; then
                    ip rule del from "$ip_addr" table "$tbl_id" priority "$tbl_id" 2>/dev/null || true
                    ip rule add from "$ip_addr" table "$tbl_id" priority "$tbl_id" 2>/dev/null || true
                fi

                # Multi-target IPv4 ICMP probe bound to interface & source IP
                v4_ok_cnt=0; v4_tot_cnt=0; best_rtt=""; rtt_min=""; rtt_max=""; loss_sum=0
                for t4 in $CFG_PING_V4; do
                    v4_tot_cnt=$((v4_tot_cnt + 1))
                    pout=$(ping -c 2 -W 1 -I "$iface" -- "$t4" 2>/dev/null || true)
                    pl=$(printf '%s\n' "$pout" | awk -F',' '/packet loss/{for(i=1;i<=NF;i++) if($i~/packet loss/){gsub(/[^0-9]/,"",$i); print $i+0; exit}}')
                    [ -z "$pl" ] && pl=100
                    loss_sum=$((loss_sum + pl))
                    if [ "$pl" -lt 100 ]; then
                        v4_ok_cnt=$((v4_ok_cnt + 1))
                        rtt_line=$(printf '%s\n' "$pout" | awk -F'=' '/round-trip|rtt/{print $2}')
                        if [ -n "$rtt_line" ]; then
                            avg_r=$(printf '%s' "$rtt_line" | awk -F'/' '{print $2}' | tr -cd '0-9.')
                            min_r=$(printf '%s' "$rtt_line" | awk -F'/' '{print $1}' | tr -cd '0-9.')
                            max_r=$(printf '%s' "$rtt_line" | awk -F'/' '{print $3}' | tr -cd '0-9.')
                            [ -z "$best_rtt" ] && best_rtt="$avg_r"
                            [ -z "$rtt_min" ] && rtt_min="$min_r"
                            [ -z "$rtt_max" ] && rtt_max="$max_r"
                        fi
                        [ "$v4_ok_cnt" -ge 2 ] && break
                    fi
                done
                if [ "$v4_ok_cnt" -gt 0 ]; then
                    health_v4="1"
                    loss_pct=$((loss_sum / v4_tot_cnt))
                    lat_ms="${best_rtt:-0.0}"
                    jit_ms=$(awk -v a="${rtt_min:-0}" -v b="${rtt_max:-0}" 'BEGIN{d=b-a; if(d<0)d=0; printf "%.1f", d}')
                elif command -v curl >/dev/null 2>&1; then
                    # TCP fallback on strict ICMP-filtered cellular NATs
                    if curl --interface "$iface" -4 -sI --max-time 2 https://1.1.1.1 >/dev/null 2>&1; then
                        health_v4="1"
                        loss_pct="0"
                        lat_ms="35.0"
                        jit_ms="2.0"
                    fi
                fi
            elif [ -n "$ip_addr" ] && [ -z "$gw" ]; then
                reason="gateway_unreachable"
            else
                # Flush stale per-WAN policy routes & rules when carrier/IP/gw drops
                ip route flush table "$tbl_id" 2>/dev/null || true
                stale_rules=$(ip rule show 2>/dev/null | awk -v p="${tbl_id}:" -v t="$tbl_id" '$1 == p && $0 ~ ("lookup " t "$") { for (i=1;i<=NF;i++) if ($i=="from") print $(i+1) }')
                for _sip in $stale_rules; do
                    ip rule del from "$_sip" table "$tbl_id" priority "$tbl_id" 2>/dev/null || true
                done
            fi

            # Independent multi-target IPv6 probe (runs even when IPv4 is UP)
            if [ "$en" != "0" ] && [ "$carrier" = "1" ] && [ -n "$ip6_addr" ]; then
                for t6 in $CFG_PING_V6; do
                    p6out=$(ping6 -c 1 -W 2 -I "$iface" -- "$t6" 2>/dev/null || true)
                    if printf '%s\n' "$p6out" | grep -q '1 packets received\|1 received'; then
                        health_v6="1"
                        if [ "$health_v4" != "1" ]; then
                            v6_rtt=$(printf '%s\n' "$p6out" | awk -F'=' '/round-trip|rtt/{split($2,a,"/"); gsub(/[^0-9.]/,"",a[2]); print a[2]}')
                            [ -n "$v6_rtt" ] && lat_ms="$v6_rtt"
                            loss_pct="0"
                        fi
                        break
                    fi
                done
            fi

            if [ "$en" != "0" ] && [ "$carrier" = "1" ]; then
                if [ "$health_v4" = "1" ] && [ "$DNS_OK" -eq 0 ]; then
                    reason="dns_failed"
                elif [ "$health_v4" = "1" ] && [ "${loss_pct:-0}" -ge 50 ]; then
                    reason="packet_loss"
                elif [ "$health_v4" = "1" ]; then
                    reason="ok"
                elif [ "$health_v6" = "1" ]; then
                    reason="ipv6_only"
                elif [ -n "$ip_addr" ] && [ -n "$gw" ]; then
                    reason="internet_unreachable"
                fi
            fi

            probe_ok=0
            [ "$health_v4" = "1" ] || [ "$health_v6" = "1" ] && probe_ok=1
            printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
                "$probe_ok" "$carrier" "${ip_addr:--}" "${gw:--}" "$health_v4" "$health_v6" \
                "$lat_ms" "$jit_ms" "$loss_pct" "$reason" "$dhcp_st" "${ip6_addr:--}" "$en" "$cfg_w" "$cfg_met" \
                > "/tmp/health_${iface}.tmp"
        ) &
    done
    wait

    ONLINE_DEVS=""
    ONLINE_V4_DEVS=""
    ONLINE_GW_PARTS=""
    SINGLE_GW=""
    SINGLE_DEV=""
    SINGLE_IP=""
    SINGLE_METRIC=99999
    FALLBACK_GW=""
    FALLBACK_DEV=""
    ONLINE_COUNT=0
    ONLINE_V4_COUNT=0
    ONLINE_V6_COUNT=0
    TOTAL_SLOTS=0

    # First pass: evaluate hysteresis state per candidate WAN interface
    EVAL_LINES=""
    for iface in $CANDIDATE_DEVS; do
        TOTAL_SLOTS=$((TOTAL_SLOTS + 1))
        probe_ok=0; carrier=0; ip_addr=""; gw=""; health_v4=0; health_v6=0
        lat_ms="0.0"; jit_ms="0.0"; loss_pct="100"; reason="unknown"; dhcp_st="unbound"; ip6_addr=""; en="1"; cfg_w="50"; cfg_met="100"
        if [ -r "/tmp/health_${iface}.tmp" ]; then
            IFS='	' read -r probe_ok carrier ip_addr gw health_v4 health_v6 lat_ms jit_ms loss_pct reason dhcp_st ip6_addr en cfg_w cfg_met < "/tmp/health_${iface}.tmp" 2>/dev/null || true
            rm -f "/tmp/health_${iface}.tmp" 2>/dev/null || true
        fi
        case "$ip_addr" in ""|-|0|--) ip_addr="" ;; esac
        case "$ip6_addr" in ""|-|0|--) ip6_addr="" ;; esac
        case "$gw" in ""|-|0|--) gw="" ;; esac

        st_file="$STATE_DIR/${iface}.state"
        prev_st="DOWN"; fail_cnt=0; ok_cnt=0; up_since=0; cd_until=0; gr_until=0; last_r="init"; prev_v4=""
        if [ -r "$st_file" ]; then
            IFS='|' read -r prev_st fail_cnt ok_cnt up_since cd_until gr_until last_r prev_v4 < "$st_file" 2>/dev/null || true
        fi
        case "$prev_v4" in 0|1) ;; *) [ "$last_r" = "ipv6_only" ] && prev_v4=0 || prev_v4=1 ;; esac
        case "$fail_cnt" in ''|*[!0-9]*) fail_cnt=0 ;; esac
        case "$ok_cnt" in ''|*[!0-9]*) ok_cnt=0 ;; esac
        case "$up_since" in ''|*[!0-9]*) up_since=0 ;; esac
        case "$cd_until" in ''|*[!0-9]*) cd_until=0 ;; esac
        case "$gr_until" in ''|*[!0-9]*) gr_until=0 ;; esac

        eff_st="$prev_st"
        eff_v4="0"
        if [ "$en" = "0" ]; then
            eff_st="DISABLED"; fail_cnt=0; ok_cnt=0; up_since=0; cd_until=0; gr_until=0; eff_v4="0"
        elif [ "$carrier" != "1" ] || { [ -z "$ip_addr" ] && [ -z "$ip6_addr" ]; }; then
            eff_st="STANDBY"; fail_cnt=0; ok_cnt=0; up_since=0; cd_until=0; gr_until=0; eff_v4="0"
        elif [ "$probe_ok" = "1" ]; then
            fail_cnt=0
            ok_cnt=$((ok_cnt + 1))
            if [ "$prev_st" = "CONNECTED" ]; then
                eff_st="CONNECTED"
                [ "$up_since" -eq 0 ] && up_since="$NOW"
                eff_v4="$health_v4"
            elif [ ! -r "$st_file" ] || [ "$prev_st" = "INIT" ]; then
                eff_st="CONNECTED"; up_since="$NOW"; cd_until=0; gr_until=0
                eff_v4="$health_v4"
            elif [ "$ok_cnt" -ge "$CFG_RECOV_TH" ] && [ "$NOW" -ge "$cd_until" ]; then
                eff_st="CONNECTED"; up_since="$NOW"; cd_until=0; gr_until=$((NOW + CFG_GRACE))
                eff_v4="$health_v4"
            else
                eff_st="RECOVERING"
                eff_v4="0"
            fi
        else
            ok_cnt=0
            fail_cnt=$((fail_cnt + 1))
            if [ "$prev_st" = "CONNECTED" ] && [ "$fail_cnt" -lt "$CFG_FAIL_TH" ]; then
                eff_st="CONNECTED"
                [ "$prev_v4" = "1" ] && [ -n "$ip_addr" ] && eff_v4="1"
            else
                eff_st="NO_INTERNET"
                up_since=0; gr_until=0; eff_v4="0"
                [ "$cd_until" -le "$NOW" ] && [ "$fail_cnt" -eq "$CFG_FAIL_TH" ] && cd_until=$((NOW + CFG_COOLDOWN))
            fi
        fi

        printf '%s|%s|%s|%s|%s|%s|%s|%s\n' "$eff_st" "$fail_cnt" "$ok_cnt" "$up_since" "$cd_until" "$gr_until" "$reason" "$eff_v4" > "${st_file}.tmp" && mv -f "${st_file}.tmp" "$st_file"

        if [ "$eff_st" = "CONNECTED" ]; then
            ONLINE_COUNT=$((ONLINE_COUNT + 1))
            ONLINE_DEVS="$ONLINE_DEVS $iface"
            if [ "$eff_v4" = "1" ] && [ -n "$ip_addr" ]; then
                ONLINE_V4_COUNT=$((ONLINE_V4_COUNT + 1))
                ONLINE_V4_DEVS="$ONLINE_V4_DEVS $iface"
            elif [ -z "$FALLBACK_DEV" ] && [ -n "$gw" ]; then
                FALLBACK_DEV="$iface"; FALLBACK_GW="$gw"
            fi
            [ "$health_v6" = "1" ] && ONLINE_V6_COUNT=$((ONLINE_V6_COUNT + 1))
        elif [ -n "$ip_addr" ] && [ "$carrier" = "1" ] && [ "$en" != "0" ]; then
            [ -z "$FALLBACK_DEV" ] && [ -n "$gw" ] && { FALLBACK_DEV="$iface"; FALLBACK_GW="$gw"; }
        fi

        EVAL_LINES="${EVAL_LINES}${iface}|${eff_st}|${carrier}|${ip_addr}|${gw}|${health_v4}|${health_v6}|${lat_ms}|${jit_ms}|${loss_pct}|${reason}|${dhcp_st}|${ip6_addr}|${en}|${cfg_w}|${cfg_met}|${up_since}|${gr_until}|${TOTAL_SLOTS}|${eff_v4}
"
    done

    # Second pass: promote best RECOVERING link immediately only during total outage (zero online WANs)
    # and clean stale state files for removed interfaces.
    _local_dir_ok=false; _local_dir_score=0; _local_dir_dev=""; _local_dir_ip=""
    while IFS='|' read -r _lif _lst _lcar _lip _lgw _lv4 _lv6 _llat _ljit _lloss _lrsn _ldhcp _lip6 _len _lw _lmet _lup _lgr _lslot _leffv4; do
        [ -z "$_lif" ] && continue
        case "$_lif" in peer_*) continue ;; esac
        if [ "$_lst" = "CONNECTED" ] && [ "$_leffv4" = "1" ] && [ -n "$_lip" ]; then
            _local_dir_ok=true
            _local_dir_dev="$_lif"; _local_dir_ip="$_lip"
            case "$_lif" in wan|pppoe-*) _sc=95 ;; *) _sc=75 ;; esac
            [ "$_sc" -gt "$_local_dir_score" ] && _local_dir_score="$_sc"
        fi
    done <<EOF_LD
$EVAL_LINES
EOF_LD
    write_local_wan_status "$NOW" "$_local_dir_ok" "$_local_dir_ok" "$_local_dir_score" "$_local_dir_dev" "$_local_dir_ip"

    # Optionally ingest fresh (<=20s) wan_direct=true paired peer WANs as virtual failover/ECMP candidates
    # Sequential non-colliding table IDs 111..119, default metric 80 so local WAN/USB always stay preferred in failover mode.
    PEER_MULTIWAN=$(uci -q get usb_wan.global.peer_multiwan 2>/dev/null || echo "1")
    ACTIVE_PEER_TBLS=""
    ACTIVE_PEER_MAP=""
    OLD_PEER_MAP=""
    [ -r "$PEER_TBL_MAP" ] && OLD_PEER_MAP=$(cat "$PEER_TBL_MAP" 2>/dev/null || true)
    if [ "$PEER_MULTIWAN" != "0" ] && [ -s "$PEER_WANS_FILE" ] && command -v jq >/dev/null 2>&1; then
        _pw_lines=$(jq -r --argjson now "$NOW" '
            .[]? | select(.wan_online == true and .wan_direct == true and (($now - (.updated_at // 0)) >= -5) and (($now - (.updated_at // 0)) <= 20) and (.ip // "") != "" and (.mac4 // "") != "") |
            ["peer_" + (.mac4 | ascii_downcase), .ip, ((.wan_score // 60) | tostring), (.hostname // "Peer")] | @tsv
        ' "$PEER_WANS_FILE" 2>/dev/null | head -n 9 || true)
        if [ -n "$_pw_lines" ]; then
            _pw_valid=""
            _pw_slot=$TOTAL_SLOTS
            while IFS='	' read -r _pif _pip _psc _phn; do
                [ -n "$_pif" ] && [ -n "$_pip" ] || continue
                case "$_pif" in peer_*) ;; *) continue ;; esac
                printf '%s' "$_pif" | grep -Eq '^[a-zA-Z0-9._-]+$' || continue
                is_valid_ipv4 "$_pip" || continue
                case "$_psc" in ''|*[!0-9]*) _psc=60 ;; esac
                ping -c 1 -W 1 -- "$_pip" >/dev/null 2>&1 || continue
                _pw_valid="${_pw_valid}${_pif}	${_pip}	${_psc}	${_phn}
"
            done <<EOF_PW
$_pw_lines
EOF_PW
            # First reserve previously assigned table IDs in 111..119 for peers that are still alive
            _reserved_tbls=""
            while IFS='	' read -r _pif _pip _psc _phn; do
                [ -n "$_pif" ] || continue
                _prev_t=$(printf '%s\n' "$OLD_PEER_MAP" | awk -F: -v k="$_pif" '$1==k {print $2; exit}')
                case "$_prev_t" in
                    11[1-9])
                        case " $_reserved_tbls " in
                            *" $_prev_t "*) ;;
                            *) _reserved_tbls="$_reserved_tbls $_prev_t" ;;
                        esac
                        ;;
                esac
            done <<EOF_PWR
$_pw_valid
EOF_PWR
            while IFS='	' read -r _pif _pip _psc _phn; do
                [ -n "$_pif" ] && [ -n "$_pip" ] || continue
                _ptbl=$(printf '%s\n' "$OLD_PEER_MAP" | awk -F: -v k="$_pif" '$1==k {print $2; exit}')
                case "$_ptbl" in
                    11[1-9])
                        case " $ACTIVE_PEER_TBLS " in *" $_ptbl "*) _ptbl="" ;; esac
                        ;;
                    *) _ptbl="" ;;
                esac
                if [ -z "$_ptbl" ]; then
                    for _cand_t in 111 112 113 114 115 116 117 118 119; do
                        case " $_reserved_tbls $ACTIVE_PEER_TBLS " in
                            *" $_cand_t "*) continue ;;
                            *) _ptbl="$_cand_t"; break ;;
                        esac
                    done
                fi
                [ -n "$_ptbl" ] || continue
                ACTIVE_PEER_TBLS="$ACTIVE_PEER_TBLS $_ptbl"
                ACTIVE_PEER_MAP="${ACTIVE_PEER_MAP}${_pif}:${_ptbl}
"
                _pw_slot=$((_pw_slot + 1))
                TOTAL_SLOTS=$_pw_slot
                CANDIDATE_DEVS="$CANDIDATE_DEVS $_pif"
                ip route replace default via "$_pip" dev br-lan table "$_ptbl" 2>/dev/null || true
                sync_table_local_routes "$_ptbl" "br-lan"
                ONLINE_COUNT=$((ONLINE_COUNT + 1))
                ONLINE_DEVS="$ONLINE_DEVS $_pif"
                ONLINE_V4_COUNT=$((ONLINE_V4_COUNT + 1))
                ONLINE_V4_DEVS="$ONLINE_V4_DEVS $_pif"
                _pmet=80
                [ "${_psc:-0}" -ge 85 ] 2>/dev/null && _pmet=70
                EVAL_LINES="${EVAL_LINES}${_pif}|CONNECTED|1|${_pip}|${_pip}|1|0|1.5|0.2|0|peer_wan|peer||1|25|${_pmet}|${NOW}|0|${_pw_slot}|1
"
            done <<EOF_PWV
$_pw_valid
EOF_PWV
        fi
    fi
    if [ -n "$ACTIVE_PEER_MAP" ]; then
        printf '%s' "$ACTIVE_PEER_MAP" > "${PEER_TBL_MAP}.tmp" 2>/dev/null && mv -f "${PEER_TBL_MAP}.tmp" "$PEER_TBL_MAP" 2>/dev/null || true
    else
        rm -f "$PEER_TBL_MAP" 2>/dev/null || true
    fi
    for _stale_pt in 111 112 113 114 115 116 117 118 119; do
        case " $ACTIVE_PEER_TBLS " in
            *" $_stale_pt "*) ;;
            *)
                [ -n "$(ip -4 route show table "$_stale_pt" 2>/dev/null)" ] && ip route flush table "$_stale_pt" 2>/dev/null || true
                ;;
        esac
    done

    for _sf in "$STATE_DIR"/*.state; do
        [ -f "$_sf" ] || continue
        _sbn="${_sf##*/}"; _sbn="${_sbn%.state}"
        case " $CANDIDATE_DEVS " in
            *" $_sbn "*) ;;
            *) rm -f "$_sf" "/tmp/health_${_sbn}.tmp" 2>/dev/null || true ;;
        esac
    done
    if [ "$ONLINE_COUNT" -eq 0 ]; then
        _promoted=0
        _NEW_EVAL=""
        while IFS='|' read -r _pif _pst _pcar _pip _pgw _pv4 _pv6 _plat _pjit _ploss _prsn _pdhcp _pip6 _pen _pw _pmet _pup _pgr _pslot _peffv4; do
            [ -z "$_pif" ] && continue
            if [ "$_promoted" -eq 0 ] && [ "$_pst" = "RECOVERING" ] && [ "$_pen" != "0" ] && { [ "$_pv4" = "1" ] || [ "$_pv6" = "1" ]; }; then
                _pst="CONNECTED"; _pup="$NOW"; _promoted=1; _peffv4="$_pv4"
                ONLINE_COUNT=$((ONLINE_COUNT + 1)); ONLINE_DEVS="$ONLINE_DEVS $_pif"
                if [ "$_pv4" = "1" ] && [ -n "$_pip" ]; then
                    ONLINE_V4_COUNT=$((ONLINE_V4_COUNT + 1)); ONLINE_V4_DEVS="$ONLINE_V4_DEVS $_pif"
                fi
                [ "$_pv6" = "1" ] && ONLINE_V6_COUNT=$((ONLINE_V6_COUNT + 1))
                printf 'CONNECTED|0|1|%s|0|0|%s|%s\n' "$NOW" "$_prsn" "$_pv4" > "${STATE_DIR}/${_pif}.state.tmp" && mv -f "${STATE_DIR}/${_pif}.state.tmp" "${STATE_DIR}/${_pif}.state"
            fi
            _NEW_EVAL="${_NEW_EVAL}${_pif}|${_pst}|${_pcar}|${_pip}|${_pgw}|${_pv4}|${_pv6}|${_plat}|${_pjit}|${_ploss}|${_prsn}|${_pdhcp}|${_pip6}|${_pen}|${_pw}|${_pmet}|${_pup}|${_pgr}|${_pslot}|${_peffv4}
"
        done <<EOF_EV
$EVAL_LINES
EOF_EV
        EVAL_LINES="$_NEW_EVAL"
    fi

    # Compute effective weights (gradual restore only if another WAN is already healthy), routes, and JSON
    LINKS_JSON="["
    first=1
    NEW_STATS="__TIME__ $NOW"
    SUM_RATE_TENTHS=0

    while IFS='|' read -r iface eff_st carrier ip_addr gw health_v4 health_v6 lat_ms jit_ms loss_pct reason dhcp_st ip6_addr en cfg_w cfg_met up_since gr_until slot_no eff_v4; do
        [ -z "$iface" ] && continue
        stype=$(get_speed_type "$iface")
        model=$(get_dev_model "$iface")
        usb_spd=$(get_usb_speed_mbps "$iface")
        pinfo=$(get_usb_proto_info "$iface")
        uproto="${pinfo%%|*}"; p_rest="${pinfo#*|}"; udrv="${p_rest%%|*}"; uvidpid="${p_rest#*|}"

        eff_w="$cfg_w"
        grace_active=false
        if [ "$eff_st" = "CONNECTED" ] && [ "$eff_v4" = "1" ] && [ -n "$ip_addr" ]; then
            if [ "$ONLINE_V4_COUNT" -eq 1 ]; then
                eff_w=100
            elif [ "$ONLINE_V4_COUNT" -gt 1 ] && [ "$gr_until" -gt "$NOW" ]; then
                eff_w=$((cfg_w / 4))
                [ "$eff_w" -lt 1 ] && eff_w=1
                grace_active=true
            fi
            if [ "$CFG_MODE" = "failover" ]; then
                if [ "$cfg_met" -lt "$SINGLE_METRIC" ]; then
                    SINGLE_METRIC="$cfg_met"
                    SINGLE_GW="$gw"
                    SINGLE_DEV="$iface"
                    SINGLE_IP="$ip_addr"
                fi
            else
                _rdev="$iface"
                case "$iface" in peer_*) _rdev="br-lan" ;; esac
                if [ -n "$gw" ]; then
                    ONLINE_GW_PARTS="$ONLINE_GW_PARTS nexthop via $gw dev $_rdev weight $eff_w"
                else
                    ONLINE_GW_PARTS="$ONLINE_GW_PARTS nexthop dev $_rdev weight $eff_w"
                fi
                if [ "$cfg_met" -lt "$SINGLE_METRIC" ] || [ -z "$SINGLE_DEV" ]; then
                    SINGLE_METRIC="$cfg_met"
                    SINGLE_GW="$gw"
                    SINGLE_DEV="$iface"
                    SINGLE_IP="$ip_addr"
                fi
            fi
        fi

        rx_b=$(read_line_val "/sys/class/net/$iface/statistics/rx_bytes" "0")
        tx_b=$(read_line_val "/sys/class/net/$iface/statistics/tx_bytes" "0")
        prev_rx=0; prev_tx=0
        if [ -f "$PREV_STATS" ]; then
            read -r _pd prev_rx prev_tx <<EOF
$(awk -v dev="$iface" '$1==dev {print $1, $2, $3; exit}' "$PREV_STATS" 2>/dev/null)
EOF
        fi
        case "$prev_rx" in ''|*[!0-9]*) prev_rx=0 ;; esac
        case "$prev_tx" in ''|*[!0-9]*) prev_tx=0 ;; esac

        rate_line=$(awk -v rx="$rx_b" -v tx="$tx_b" -v prx="$prev_rx" -v ptx="$prev_tx" -v delta="$TIME_DELTA" 'BEGIN {
            rm = (prx > 0 && rx >= prx && delta > 0) ? ((rx - prx) * 8 / delta / 1000000) : 0;
            tm = (ptx > 0 && tx >= ptx && delta > 0) ? ((tx - ptx) * 8 / delta / 1000000) : 0;
            tot = rm + tm;
            printf "%.2f\t%.2f\t%.1f\t%.0f", rm, tm, tot, tot * 10;
        }')
        IFS='	' read -r rx_mbps tx_mbps rate_mbps rate_tenths <<EOF
$rate_line
EOF
        NEW_STATS="${NEW_STATS}
${iface} ${rx_b:-0} ${tx_b:-0}"
        SUM_RATE_TENTHS=$((SUM_RATE_TENTHS + ${rate_tenths:-0}))

        uptime_sec=0
        [ "$up_since" -gt 0 ] && [ "$NOW" -ge "$up_since" ] && uptime_sec=$((NOW - up_since))

        slot_label="USB"
        [ "$stype" = "usb3" ] && slot_label="USB 3.0"
        [ "$stype" = "usb2" ] && slot_label="USB 2.0"
        [ "$stype" = "wan" ] && slot_label="Gigabit WAN"
        [ "$stype" = "repeater" ] && slot_label="Wi-Fi Repeater"
        [ "$stype" = "peer" ] && slot_label="Peer Router WAN"
        case "$iface" in pppoe-*|ppp*) slot_label="PPPoE WAN" ;; 464-*) slot_label="464XLAT" ;; esac

        item=$(jq -cn \
            --arg id "$iface" --argjson slot "${slot_no:-1}" --arg label "$slot_label #$slot_no" \
            --arg type "$stype" --arg st "$eff_st" --arg reason "$reason" --arg model "$model" \
            --arg ip "${ip_addr:---}" --arg gw "${gw:---}" --arg ip6 "${ip6_addr:---}" \
            --arg dhcp "$dhcp_st" --arg uproto "$uproto" --arg drv "$udrv" --arg vp "$uvidpid" \
            --argjson v4 "$([ "$health_v4" = "1" ] && echo true || echo false)" \
            --argjson v6 "$([ "$health_v6" = "1" ] && echo true || echo false)" \
            --argjson enabled "$([ "$en" != "0" ] && echo true || echo false)" \
            --argjson grace "$grace_active" \
            --argjson uspd "${usb_spd:-0}" --argjson w "$cfg_w" --argjson ew "$eff_w" --argjson met "$cfg_met" \
            --argjson upsec "$uptime_sec" --argjson loss "${loss_pct:-0}" \
            --argjson rx "${rx_b:-0}" --argjson tx "${tx_b:-0}" \
            --argjson lat "${lat_ms:-0}" --argjson jit "${jit_ms:-0}" \
            --argjson rmb "${rx_mbps:-0}" --argjson tmb "${tx_mbps:-0}" --argjson smb "${rate_mbps:-0}" \
            '{id:$id,slot:$slot,label:$label,type:$type,status:$st,reason:$reason,model:$model,ip:$ip,gw:$gw,ipv6_ip:$ip6,dhcp_status:$dhcp,ipv4_up:$v4,ipv6_up:$v6,enabled:$enabled,grace_active:$grace,usb_speed_mbps:$uspd,usb_proto:$uproto,driver:$drv,vid_pid:$vp,weight:$w,effective_weight:$ew,metric:$met,uptime_sec:$upsec,loss_pct:$loss,latency_ms:$lat,jitter_ms:$jit,rx_mbps:$rmb,tx_mbps:$tmb,speed_mbps:$smb,rx_bytes:$rx,tx_bytes:$tx}' 2>/dev/null || \
            printf '{"id":"%s","slot":%s,"label":"%s #%s","type":"%s","status":"%s","model":"%s","ip":"%s","gw":"%s","speed_mbps":%s,"rx_bytes":%s,"tx_bytes":%s}' "$iface" "$slot_no" "$slot_label" "$slot_no" "$stype" "$eff_st" "$model" "${ip_addr:---}" "${gw:---}" "${rate_mbps:-0}" "$rx_b" "$tx_b")

        [ "$first" -eq 0 ] && LINKS_JSON="$LINKS_JSON,"
        LINKS_JSON="$LINKS_JSON$item"
        first=0
    done <<EOF
$EVAL_LINES
EOF
    LINKS_JSON="$LINKS_JSON]"

    printf '%s\n' "$NEW_STATS" > "$PREV_STATS.new" && mv -f "$PREV_STATS.new" "$PREV_STATS"

    # Prune competing/unhealthy defaults cleanly so failover ALWAYS guarantees a single consistent WAN IP
    if [ "$ONLINE_V4_COUNT" -gt 0 ]; then
        if [ "$CFG_MODE" = "failover" ] && [ -n "$SINGLE_DEV" ]; then
            for iface in $CANDIDATE_DEVS; do
                case "$iface" in peer_*) continue ;; esac
                [ "$iface" = "$SINGLE_DEV" ] && continue
                while [ -n "$(ip -4 route show default dev "$iface" 2>/dev/null)" ]; do
                    ip route del default dev "$iface" 2>/dev/null || break
                done
            done
        else
            for iface in $CANDIDATE_DEVS; do
                case "$iface" in peer_*) continue ;; esac
                case " $ONLINE_V4_DEVS " in
                    *" $iface "*) ;;
                    *) [ -n "$(ip -4 route show default dev "$iface" 2>/dev/null)" ] && ip route del default dev "$iface" 2>/dev/null || true ;;
                esac
            done
        fi
    elif [ -n "$FALLBACK_DEV" ]; then
        for iface in $CANDIDATE_DEVS; do
            case "$iface" in peer_*) continue ;; esac
            [ "$iface" = "$FALLBACK_DEV" ] && continue
            [ -n "$(ip -4 route show default dev "$iface" 2>/dev/null)" ] && ip route del default dev "$iface" 2>/dev/null || true
        done
    else
        for iface in $CANDIDATE_DEVS; do
            case "$iface" in peer_*) continue ;; esac
            [ -n "$(ip -4 route show default dev "$iface" 2>/dev/null)" ] && ip route del default dev "$iface" 2>/dev/null || true
        done
    fi

    # Sync manual per-device WAN pinning policy rules (auto-falls back to primary if pinned WAN drops)
    sync_device_wan_pins "$ONLINE_V4_DEVS"

    CURR_SIG=""
    if [ "$ONLINE_V4_COUNT" -gt 1 ] && [ "$CFG_MODE" != "failover" ]; then
        if [ "$CFG_MODE" = "broadcast" ]; then
            MODE="ECMP L4 BALANCED (no packet duplication)"
        else
            MODE="ECMP L4 BALANCED"
        fi
        CURR_SIG="ECMP:$ONLINE_GW_PARTS"
    elif [ "$ONLINE_V4_COUNT" -ge 1 ]; then
        if [ "$CFG_MODE" = "failover" ]; then
            MODE="ACTIVE FAILOVER ($SINGLE_DEV)"
        else
            MODE="SINGLE ACTIVE ($SINGLE_DEV)"
        fi
        if [ -n "$SINGLE_GW" ]; then
            CURR_SIG="SINGLE:via $SINGLE_GW dev $SINGLE_DEV"
        else
            CURR_SIG="SINGLE:dev $SINGLE_DEV"
        fi
    elif [ "$ONLINE_COUNT" -gt 0 ]; then
        MODE="IPV6 ONLY ACTIVE"
        if [ -n "$FALLBACK_DEV" ]; then
            [ -n "$FALLBACK_GW" ] && CURR_SIG="FALLBACK:via $FALLBACK_GW dev $FALLBACK_DEV" || CURR_SIG="FALLBACK:dev $FALLBACK_DEV"
        else
            CURR_SIG="IPV6_ONLINE"
        fi
    elif [ -n "$FALLBACK_DEV" ]; then
        MODE="OFFLINE"
        [ -n "$FALLBACK_GW" ] && CURR_SIG="FALLBACK:via $FALLBACK_GW dev $FALLBACK_DEV" || CURR_SIG="FALLBACK:dev $FALLBACK_DEV"
    else
        MODE="OFFLINE"
        CURR_SIG="OFFLINE"
    fi

    PREV_SIG=""
    [ -r "$ACTIVE_SIG_FILE" ] && IFS= read -r PREV_SIG < "$ACTIVE_SIG_FILE" 2>/dev/null || true
    ROUTE_EXISTS=$(ip -4 route show default 2>/dev/null)
    ROUTE_MATCH=0
    if [ -n "$ROUTE_EXISTS" ]; then
        case "$CURR_SIG" in
            ECMP:*)
                _want_nh=$(printf '%s\n' "$ONLINE_GW_PARTS" | awk '{
                    for(i=1;i<=NF;i++) {
                        if($i=="nexthop") {
                            if(d!="") printf "%s|%s|%s\n", g, d, w
                            g=""; d=""; w="1"
                        } else if($i=="via") g=$(i+1)
                        else if($i=="dev") d=$(i+1)
                        else if($i=="weight") w=$(i+1)
                    }
                    if(d!="") printf "%s|%s|%s\n", g, d, w
                }' | sort)
                _act_nh=$(printf '%s\n' "$ROUTE_EXISTS" | awk '
                    /^default/ && $0 !~ /nexthop/ { bad=1 }
                    /nexthop/ {
                        g=""; d=""; w="1"
                        for(i=1;i<=NF;i++) {
                            if($i=="via") g=$(i+1)
                            else if($i=="dev") d=$(i+1)
                            else if($i=="weight") w=$(i+1)
                        }
                        if(d!="") printf "%s|%s|%s\n", g, d, w
                    }
                    END { if(bad) print "BAD" }
                ' | sort)
                [ -n "$_want_nh" ] && [ "$_want_nh" = "$_act_nh" ] && ROUTE_MATCH=1
                ;;
            SINGLE:via\ *|FALLBACK:via\ *)
                _exp_tail="${CURR_SIG#*:}"
                _exp_gw=$(printf '%s' "$_exp_tail" | awk '{print $2}')
                _exp_dev=$(printf '%s' "$_exp_tail" | awk '{print $4}')
                _act_s=$(printf '%s\n' "$ROUTE_EXISTS" | awk '
                    /nexthop/ { bad=1 }
                    /^default/ {
                        cnt++; g=""; d=""
                        for(i=1;i<=NF;i++) {
                            if($i=="via") g=$(i+1)
                            else if($i=="dev") d=$(i+1)
                        }
                    }
                    END { if(!bad && cnt==1) printf "%s|%s", g, d }
                ')
                [ "$_act_s" = "${_exp_gw}|${_exp_dev}" ] && ROUTE_MATCH=1
                ;;
            SINGLE:dev\ *|FALLBACK:dev\ *)
                _exp_dev="${CURR_SIG#*:dev }"
                _act_s=$(printf '%s\n' "$ROUTE_EXISTS" | awk '
                    /nexthop/ { bad=1 }
                    /^default/ {
                        cnt++; g=""; d=""
                        for(i=1;i<=NF;i++) {
                            if($i=="via") g=$(i+1)
                            else if($i=="dev") d=$(i+1)
                        }
                    }
                    END { if(!bad && cnt==1) printf "%s|%s", g, d }
                ')
                [ "$_act_s" = "|${_exp_dev}" ] && ROUTE_MATCH=1
                ;;
            OFFLINE|IPV6_ONLINE)
                ROUTE_MATCH=1
                ;;
        esac
    elif [ "$CURR_SIG" = "OFFLINE" ] || [ "$CURR_SIG" = "IPV6_ONLINE" ]; then
        ROUTE_MATCH=1
    fi
    if [ "$CURR_SIG" != "$PREV_SIG" ] || [ "$ROUTE_MATCH" -eq 0 ]; then
        if [ "$ONLINE_V4_COUNT" -gt 1 ] && [ "$CFG_MODE" != "failover" ]; then
            ip route replace default scope global $ONLINE_GW_PARTS 2>/dev/null || true
        elif [ "$ONLINE_V4_COUNT" -ge 1 ]; then
            _prev_dev=""; _prev_ip=""
            [ -r "$ACTIVE_DEV_FILE" ] && IFS='|' read -r _prev_dev _prev_ip < "$ACTIVE_DEV_FILE" 2>/dev/null || true
            apply_single_default_route "$SINGLE_DEV" "$SINGLE_GW"
            if [ "$CFG_MODE" = "failover" ] && [ -n "$_prev_dev" ] && [ "$_prev_dev" != "$SINGLE_DEV" ]; then
                # Targeted conntrack delete for old WAN IP only (never global conntrack -F!)
                if [ -n "$_prev_ip" ] && is_valid_ipv4 "$_prev_ip" && command -v conntrack >/dev/null 2>&1; then
                    conntrack -D -q "$_prev_ip" >/dev/null 2>&1 || true
                    conntrack -D -r "$_prev_ip" >/dev/null 2>&1 || true
                fi
            fi
            printf '%s|%s\n' "$SINGLE_DEV" "$SINGLE_IP" > "$ACTIVE_DEV_FILE"
        elif [ -n "$FALLBACK_DEV" ]; then
            apply_single_default_route "$FALLBACK_DEV" "$FALLBACK_GW"
        fi
        printf '%s\n' "$CURR_SIG" > "$ACTIVE_SIG_FILE"
    fi

    TOTAL_COMBINED_MBPS="$((SUM_RATE_TENTHS / 10)).$((SUM_RATE_TENTHS % 10))"

    cat << JSON > "$STATUS_FILE.tmp"
{
  "updated_at": $NOW,
  "active_count": $ONLINE_COUNT,
  "active_v4_count": $ONLINE_V4_COUNT,
  "total_slots": $TOTAL_SLOTS,
  "mode": "$MODE",
  "strategy": "$CFG_MODE",
  "router_cpu_pct": ${ROUTER_CPU_PCT:-0.0},
  "dns_ok": $([ "$DNS_OK" -eq 1 ] && echo true || echo false),
  "combined_speed_mbps": $TOTAL_COMBINED_MBPS,
  "links": $LINKS_JSON
}
JSON
    mv -f "$STATUS_FILE.tmp" "$STATUS_FILE"

    # Debounced human-readable IPv4 / IPv6 status notifications (2 consecutive samples to prevent flap spam)
    if type emit_maxnet_event >/dev/null 2>&1; then
        _cur_v4=0; [ "$ONLINE_V4_COUNT" -gt 0 ] && _cur_v4=1
        _cur_v6=0; [ "$ONLINE_V6_COUNT" -gt 0 ] && _cur_v6=1
        _pv4=""; _pv6=""; _p4f=0; _p6f=0
        if [ -r "$PROTO_ALERT_STATE" ]; then
            IFS='|' read -r _pv4 _pv6 _p4f _p6f < "$PROTO_ALERT_STATE" 2>/dev/null || true
        fi
        case "$_p4f" in ''|*[!0-9]*) _p4f=0 ;; esac
        case "$_p6f" in ''|*[!0-9]*) _p6f=0 ;; esac
        if [ -z "$_pv4" ] || [ -z "$_pv6" ]; then
            # Seed baseline silently on boot / daemon start
            _pv4="$_cur_v4"; _pv6="$_cur_v6"; _p4f=0; _p6f=0
        else
            if [ "$_cur_v4" != "$_pv4" ]; then
                _p4f=$((_p4f + 1))
                if [ "$_p4f" -ge 2 ]; then
                    _pv4="$_cur_v4"; _p4f=0
                    if [ "$_cur_v4" -eq 0 ]; then
                        if [ "$_cur_v6" -eq 1 ]; then
                            emit_maxnet_event "ipv4_status" "warning" "IPv4 Internet Lost" "IPv4 stopped working, so some websites and apps may not open. IPv6 is still working normally." "" ""
                        else
                            emit_maxnet_event "ipv4_status" "danger" "Internet Disconnected" "Both IPv4 and IPv6 stopped responding. Check your phone cable or broadband connection." "" ""
                        fi
                    else
                        emit_maxnet_event "ipv4_status" "success" "IPv4 Internet Restored" "IPv4 connectivity is back online. All websites and apps can connect normally." "" ""
                    fi
                fi
            else
                _p4f=0
            fi
            if [ "$_cur_v6" != "$_pv6" ]; then
                _p6f=$((_p6f + 1))
                if [ "$_p6f" -ge 2 ]; then
                    _pv6="$_cur_v6"; _p6f=0
                    if [ "$_cur_v6" -eq 0 ]; then
                        if [ "$_cur_v4" -eq 1 ]; then
                            emit_maxnet_event "ipv6_status" "warning" "IPv6 Internet Lost" "IPv6 stopped responding on your internet link. IPv4 is still working normally." "" ""
                        else
                            emit_maxnet_event "ipv6_status" "warning" "IPv6 Internet Lost" "IPv6 connectivity dropped along with IPv4." "" ""
                        fi
                    else
                        emit_maxnet_event "ipv6_status" "success" "IPv6 Internet Restored" "IPv6 connectivity is back online and working normally." "" ""
                    fi
                fi
            else
                _p6f=0
            fi
        fi
        printf '%s|%s|%s|%s\n' "$_pv4" "$_pv6" "$_p4f" "$_p6f" > "$PROTO_ALERT_STATE" 2>/dev/null || true
    fi
    sleep_int "${CFG_PING_INTERVAL:-15}"
done
