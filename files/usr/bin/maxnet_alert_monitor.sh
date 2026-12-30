#!/bin/sh
# ==============================================================================
# MAXNET Router OS — maxnet_alert_monitor
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# ==============================================================================
# MAXNET OS 24/7 AUTONOMOUS HARDWARE & NETWORK ALERT MONITOR DAEMON
# Zero-overhead sysfs carrier & USB event polling | Immediate webhook dispatch
# ==============================================================================

CONF_FILE="/etc/maxnet_webhooks.json"

get_friendly_name() {
    ser="$1"
    mfg="$2"
    prod="$3"
    case "$prod" in
        *SAMSUNG*|*Galaxy*) echo "Samsung Smartphone"; return ;;
        *Xiaomi*|*"Mi "*|*Redmi*|*POCO*|*laurel*) echo "Xiaomi / POCO Phone"; return ;;
        *iPhone*|*Apple*) echo "Apple iPhone Tether"; return ;;
    esac
    if [ -n "$mfg" ] && [ -n "$prod" ]; then
        echo "$mfg $prod"
    elif [ -n "$prod" ]; then
        echo "$prod"
    else
        echo "USB Device"
    fi
}

dispatch() {
    title="$1"
    msg="$2"
    level="$3"
    ev_type="$4"
    reason="${5:-}"
    proof="${6:-}"

    [ ! -f "$CONF_FILE" ] && return
    m_en=$(jq -r '.master_enabled // false' "$CONF_FILE" 2>/dev/null)
    [ "$m_en" != "true" ] && return

    if [ ! -f /etc/maxnet_event_routing.json ]; then
        e_en=$(jq -r --arg et "$ev_type" 'if (.events | type) == "object" and (.events | has($et)) then (.events[$et] | tostring) else "true" end' "$CONF_FILE" 2>/dev/null)
        [ "$e_en" != "true" ] && return
    fi

    [ -r /www/cgi-bin/lib/auth_check.sh ] && . /www/cgi-bin/lib/auth_check.sh 2>/dev/null || true
    ikey=""
    type get_internal_webhook_key >/dev/null 2>&1 && ikey=$(get_internal_webhook_key)

    payload=$(jq -c -n --arg t "$title" --arg m "$msg" --arg l "$level" --arg et "$ev_type" --arg rs "$reason" --arg pf "$proof" \
        '{action:"dispatch", title:$t, message:$m, level:$l, event_type:$et, reason:$rs, proof:$pf}')
    
    ( curl -s -m 8 -X POST "http://127.0.0.1:8080/cgi-bin/webhooks" \
        -H "Content-Type: application/json" \
        -H "Authorization: Internal ${ikey}" \
        -d "$payload" </dev/null >/dev/null 2>&1 ) &
}

usb_dev_proof() {
    local b="$1" u="/sys/bus/usb/devices/$1"
    local vid pid spd drv dm
    if [ -d "$u" ]; then
        vid=$(cat "$u/idVendor" 2>/dev/null || echo "?")
        pid=$(cat "$u/idProduct" 2>/dev/null || echo "?")
        spd=$(cat "$u/speed" 2>/dev/null || echo "?")
        drv=$(for i in "$u":*; do [ -L "$i/driver" ] && basename "$(readlink "$i/driver")"; done 2>/dev/null | sort -u | tr '\n' ',' | sed 's/,$//')
        printf "Port: %s | VID:PID: %s:%s | Speed: %s Mbps\nDriver: %s" "$b" "$vid" "$pid" "$spd" "${drv:-none}"
    else
        dm=$(dmesg 2>/dev/null | grep -iE "usb ${b}|disconnect" | tail -n 2 | sed 's/^\[[^]]*\] //' | tr '\n' ' | ' | cut -c 1-200)
        printf "Port: %s | State: detached\nKernel: %s" "$b" "${dm:-no recent usb log}"
    fi
}

wan_net_proof() {
    local def_all nh_list def dev gw ip car gw_rtt p1 p8 ecmp_lbl=""
    def_all=$(ip -4 route show default 2>/dev/null)
    nh_list=$(printf '%s\n' "$def_all" | awk '
        /nexthop/ {
            d=""; g=""; w=""
            for(i=1;i<=NF;i++) {
                if($i=="dev") d=$(i+1)
                else if($i=="via") g=$(i+1)
                else if($i=="weight") w=$(i+1)
            }
            if(d!="") printf "%s|%s|%s\n", d, g, w
        }
    ')
    if [ -n "$nh_list" ]; then
        IFS='|' read -r dev gw _ <<EOF_NH
$nh_list
EOF_NH
        ecmp_lbl=$(printf '%s\n' "$nh_list" | awk -F'|' '{printf "%s%s(%s%s)", (NR>1?", ":""), $1, ($2!=""?$2:"direct"), ($3!=""?" w="$3:"")}')
    else
        def=$(printf '%s\n' "$def_all" | head -n 1)
        dev=$(printf '%s' "$def" | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); exit}}')
        gw=$(printf '%s' "$def" | awk '{for(i=1;i<=NF;i++) if($i=="via"){print $(i+1); exit}}')
    fi
    ip=""
    [ -n "$dev" ] && ip=$(ip -4 addr show dev "$dev" 2>/dev/null | awk '/inet /{print $2; exit}' | cut -d/ -f1)
    car="?"
    [ -n "$dev" ] && [ -r "/sys/class/net/$dev/carrier" ] && car=$(cat "/sys/class/net/$dev/carrier" 2>/dev/null || echo "?")
    gw_rtt="n/a"
    [ -n "$gw" ] && gw_rtt=$(ping -c 1 -W 1 -- "$gw" 2>/dev/null | awk -F'time=' 'NF>1{print $2; exit}' | awk '{print $1"ms"}')
    [ -z "$gw_rtt" ] && gw_rtt="timeout"
    p1=$(ping -c 1 -W 1 1.1.1.1 2>/dev/null | awk -F'time=' 'NF>1{print $2; exit}' | awk '{print $1"ms"}')
    [ -z "$p1" ] && p1="timeout"
    p8=$(ping -c 1 -W 1 8.8.8.8 2>/dev/null | awk -F'time=' 'NF>1{print $2; exit}' | awk '{print $1"ms"}')
    [ -z "$p8" ] && p8="timeout"
    if [ -n "$ecmp_lbl" ]; then
        printf "WAN ECMP: %s\nPrimary: %s (carrier=%s) | IP: %s | GW: %s (ping: %s)\nUpstream: 1.1.1.1=%s | 8.8.8.8=%s" \
            "$ecmp_lbl" "${dev:-none}" "$car" "${ip:-none}" "${gw:-none}" "$gw_rtt" "$p1" "$p8"
    else
        printf "WAN Dev: %s (carrier=%s) | IP: %s\nGateway: %s (ping: %s)\nUpstream: 1.1.1.1=%s | 8.8.8.8=%s" \
            "${dev:-none}" "$car" "${ip:-none}" "${gw:-none}" "$gw_rtt" "$p1" "$p8"
    fi
}

# 1. Power / Startup Notification
UPTIME_SEC=$(awk '{print int($1)}' /proc/uptime 2>/dev/null || echo 0)
if [ "$UPTIME_SEC" -lt 180 ]; then
    UPTIME_FMT=$(uptime | awk -F'up ' '{print $2}' | awk -F',' '{print $1}')
    dispatch "Router Startup & Power Restored" "MAXNET Gateway has booted up. System uptime: ${UPTIME_FMT:-just now}." "info" "power_event"
fi

# Initial State: USB Devices (zero-fork POSIX builtins)
scan_usb_devices() {
    out=""
    for u in /sys/bus/usb/devices/*; do
        [ -f "$u/devnum" ] || continue
        b="${u##*/}"
        case "$b" in *:*) continue;; usb*) continue;; esac
        ser="$b"; prod=""; mfg=""
        [ -r "$u/serial" ] && IFS= read -r ser < "$u/serial" 2>/dev/null || true
        [ -r "$u/product" ] && IFS= read -r prod < "$u/product" 2>/dev/null || true
        [ -r "$u/manufacturer" ] && IFS= read -r mfg < "$u/manufacturer" 2>/dev/null || true
        fname=$(get_friendly_name "$ser" "$mfg" "$prod")
        clean_fname=""
        _rest="$fname"
        while [ -n "$_rest" ]; do
            case "$_rest" in
                *" "*) clean_fname="${clean_fname}${_rest%% *}_"; _rest="${_rest#* }" ;;
                *) clean_fname="${clean_fname}${_rest}"; _rest="" ;;
            esac
        done
        out="$out ${b}@${clean_fname}"
    done
    echo "$out"
}

PREV_USB=$(scan_usb_devices)

# Initial State: LAN Carrier Ports (zero-fork POSIX builtins)
scan_lan_ports() {
    out=""
    for p in /sys/class/net/lan*; do
        [ -d "$p" ] || continue
        port_name="${p##*/}"
        c=0
        IFS= read -r c < "$p/carrier" 2>/dev/null || c=0
        out="$out ${port_name}:$c"
    done
    echo "$out"
}

PREV_PORTS=$(scan_lan_ports)

PREV_INTERNET=1
INTERNET_FAIL_COUNT=0
PREV_CUSTOM_IP_STATE=1
CUSTOM_IP_FAIL_COUNT=0

ALERT_INITIALIZED=0
CONF_STAMP=""
CACHED_MASTER_EN="false"
CACHED_TARGET_IP=""
PREV_TARGET_IP=""
MODE_STAMP=""
CACHED_OP_MODE="router"
CACHED_PAIRED_CTRL=""

get_file_stamp() {
    local f="$1"
    [ -f "$f" ] || { printf ''; return 0; }
    stat -c '%Y:%s:%i' "$f" 2>/dev/null || ls -l --full-time "$f" 2>/dev/null || ls -l "$f" 2>/dev/null || printf ''
}

refresh_alert_conf_cache() {
    local stamp raw
    if [ ! -f "$CONF_FILE" ]; then
        CONF_STAMP=""
        CACHED_MASTER_EN="false"
        CACHED_TARGET_IP=""
        return 0
    fi
    stamp=$(get_file_stamp "$CONF_FILE")
    [ -n "$stamp" ] && [ "$stamp" = "$CONF_STAMP" ] && return 0
    raw=$(jq -r '(.master_enabled // false | tostring), (.custom_ip_target // "")' "$CONF_FILE" 2>/dev/null || true)
    if [ -n "$raw" ]; then
        CONF_STAMP="$stamp"
        {
            IFS= read -r CACHED_MASTER_EN || CACHED_MASTER_EN="false"
            IFS= read -r CACHED_TARGET_IP || CACHED_TARGET_IP=""
        } <<EOF
$raw
EOF
        CACHED_TARGET_IP=$(printf '%s' "$CACHED_TARGET_IP" | tr -cd 'a-zA-Z0-9.:_-')
        case "$CACHED_TARGET_IP" in -*) CACHED_TARGET_IP="" ;; esac
    else
        CACHED_MASTER_EN="false"
        CACHED_TARGET_IP=""
    fi
}

refresh_op_mode_cache() {
    local stamp
    if [ ! -f /etc/config/maxnet_mesh ]; then
        MODE_STAMP=""
        CACHED_OP_MODE="router"
        CACHED_PAIRED_CTRL=""
        return 0
    fi
    stamp=$(get_file_stamp /etc/config/maxnet_mesh)
    [ -n "$stamp" ] && [ "$stamp" = "$MODE_STAMP" ] && return 0
    MODE_STAMP="$stamp"
    CACHED_OP_MODE=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
    [ -n "$CACHED_OP_MODE" ] || CACHED_OP_MODE="router"
    CACHED_PAIRED_CTRL=$(uci -q get maxnet_mesh.local.paired_controller_id 2>/dev/null || echo "")
}

while true; do
    refresh_alert_conf_cache
    if [ "$CACHED_MASTER_EN" != "true" ]; then
        ALERT_INITIALIZED=0
        sleep 15
        continue
    fi
    refresh_op_mode_cache
    if [ "$ALERT_INITIALIZED" -eq 0 ]; then
        PREV_USB=$(scan_usb_devices)
        PREV_PORTS=$(scan_lan_ports)
        ALERT_INITIALIZED=1
    fi

    # ------------------ A. USB & PHONE HOTPLUG ------------------
    CURR_USB=$(scan_usb_devices)

    # Check for disconnected devices
    for old_dev in $PREV_USB; do
        [ -z "$old_dev" ] && continue
        dev_id="${old_dev%%@*}"
        dev_name=$(echo "${old_dev#*@}" | tr '_' ' ')
        case " $CURR_USB " in
            *" ${dev_id}@"*) ;;
            *)
                dispatch "USB Device Disconnected" "Phone or USB modem (${dev_name}) was disconnected from router USB port." "warning" "usb_plugged" \
                    "USB device detached from port ${dev_id} (cable unplug, phone reset, or power drop)" \
                    "$(usb_dev_proof "$dev_id")"
                ;;
        esac
    done

    # Check for newly connected devices
    for new_dev in $CURR_USB; do
        [ -z "$new_dev" ] && continue
        dev_id="${new_dev%%@*}"
        dev_name=$(echo "${new_dev#*@}" | tr '_' ' ')
        case " $PREV_USB " in
            *" ${dev_id}@"*) ;;
            *)
                dispatch "USB Device Connected: $dev_name" "New USB hardware attached to router port (${dev_name})." "info" "usb_plugged" \
                    "New USB device enumerated on port ${dev_id}" \
                    "$(usb_dev_proof "$dev_id")"
                ;;
        esac
    done
    PREV_USB="$CURR_USB"

    # ------------------ B. LAN ETHERNET CABLES ------------------
    CURR_PORTS=$(scan_lan_ports)
    for port_info in $CURR_PORTS; do
        [ -z "$port_info" ] && continue
        port_name="${port_info%%:*}"
        c="${port_info#*:}"
        prev_c=""
        for _pp in $PREV_PORTS; do
            case "$_pp" in
                "${port_name}:"[0-9]) prev_c="${_pp#*:}"; break ;;
            esac
        done
        if [ -n "$prev_c" ] && [ "$prev_c" != "$c" ]; then
            p_up=$(echo "$port_name" | tr 'a-z' 'A-Z')
            if [ "$c" = "1" ]; then
                spd=$(cat "/sys/class/net/${port_name}/speed" 2>/dev/null || echo 1000)
                dup=$(cat "/sys/class/net/${port_name}/duplex" 2>/dev/null || echo full)
                dispatch "Ethernet Cable Plugged: $p_up" "Physical Ethernet link established on $p_up at ${spd} Mbps." "info" "lan_plugged" \
                    "Carrier transitioned 0 -> 1 on ${port_name} (${spd} Mbps ${dup})" \
                    "Port: ${port_name} | Carrier: 1 | Speed: ${spd} Mbps | Duplex: ${dup}"
            else
                dispatch "Ethernet Cable Unplugged: $p_up" "Physical Ethernet link disconnected on port $p_up." "warning" "lan_plugged" \
                    "Carrier transitioned 1 -> 0 on ${port_name} (cable removed or peer powered off)" \
                    "Port: ${port_name} | Carrier: 0"
            fi
        fi
    done
    PREV_PORTS="$CURR_PORTS"

    # ------------------ C. CUSTOM IP WATCHDOG ------------------
    TARGET_IP="$CACHED_TARGET_IP"
    if [ "$TARGET_IP" != "$PREV_TARGET_IP" ]; then
        PREV_TARGET_IP="$TARGET_IP"
        CUSTOM_IP_FAIL_COUNT=0
        PREV_CUSTOM_IP_STATE=1
    fi
    if [ -n "$TARGET_IP" ]; then
        _p_out=$(ping -c 1 -W 1 -- "$TARGET_IP" 2>/dev/null)
        if [ $? -eq 0 ]; then
            CUSTOM_IP_FAIL_COUNT=0
            if [ "$PREV_CUSTOM_IP_STATE" -eq 0 ]; then
                PREV_CUSTOM_IP_STATE=1
                _rtt=$(printf '%s' "$_p_out" | awk -F'time=' 'NF>1{print $2; exit}' | awk '{print $1"ms"}')
                _rt=$(ip -4 route get "$TARGET_IP" 2>/dev/null | head -n 1 | cut -c 1-100)
                dispatch "Monitored Host Online: $TARGET_IP" "Target host device $TARGET_IP is back online and responding." "info" "custom_ip" \
                    "ICMP echo reply restored from ${TARGET_IP} (${_rtt:-ok})" \
                    "Target: ${TARGET_IP} | RTT: ${_rtt:-ok}
Route: ${_rt:-default}"
            fi
        else
            CUSTOM_IP_FAIL_COUNT=$((CUSTOM_IP_FAIL_COUNT + 1))
            if [ "$CUSTOM_IP_FAIL_COUNT" -ge 2 ] && [ "$PREV_CUSTOM_IP_STATE" -eq 1 ]; then
                PREV_CUSTOM_IP_STATE=0
                _rt=$(ip -4 route get "$TARGET_IP" 2>/dev/null | head -n 1 | cut -c 1-100)
                dispatch "Monitored Host Offline: $TARGET_IP" "Target host device $TARGET_IP has gone OFFLINE or stopped responding on the network." "danger" "custom_ip" \
                    "${CUSTOM_IP_FAIL_COUNT} consecutive ICMP pings to ${TARGET_IP} timed out" \
                    "Target: ${TARGET_IP} | Fails: ${CUSTOM_IP_FAIL_COUNT} (100% packet loss)
Route: ${_rt:-unreachable}"
            fi
        fi
    fi

    # ------------------ D. WAN / INTERNET WATCHDOG (skip in AP/bridge/repeater/unpaired mesh_node modes; multilinkd handles dual-stack when running) ------------------
    SKIP_WAN_CHECK=0
    case "$CACHED_OP_MODE" in
        ap|bridge|repeater) SKIP_WAN_CHECK=1 ;;
        mesh_node) [ -z "$CACHED_PAIRED_CTRL" ] && SKIP_WAN_CHECK=1 ;;
    esac
    if [ "$SKIP_WAN_CHECK" -eq 1 ]; then
        INTERNET_FAIL_COUNT=0
    elif pgrep -f '[m]ultilinkd\.sh' >/dev/null 2>&1 && [ -s /tmp/multilink_status.json ]; then
        INTERNET_FAIL_COUNT=0
    elif ping -c 1 -W 1 1.1.1.1 >/dev/null 2>&1 || ping -c 1 -W 1 8.8.8.8 >/dev/null 2>&1 || ping6 -c 1 -W 1 2606:4700:4700::1111 >/dev/null 2>&1; then
        INTERNET_FAIL_COUNT=0
        if [ "$PREV_INTERNET" -eq 0 ]; then
            PREV_INTERNET=1
            dispatch "Internet Restored" "Your router is back online and internet access is working again." "info" "wan_disconnect" \
                "Upstream connectivity check succeeded" "$(wan_net_proof)"
        fi
    else
        INTERNET_FAIL_COUNT=$((INTERNET_FAIL_COUNT + 1))
        if [ "$INTERNET_FAIL_COUNT" -ge 2 ] && [ "$PREV_INTERNET" -eq 1 ]; then
            PREV_INTERNET=0
            dispatch "Internet Disconnected" "Your router cannot reach the internet right now. Check the phone cable or broadband line." "danger" "wan_disconnect" \
                "${INTERNET_FAIL_COUNT} consecutive upstream connectivity checks failed" "$(wan_net_proof)"
        fi
    fi

    sleep 15
done
