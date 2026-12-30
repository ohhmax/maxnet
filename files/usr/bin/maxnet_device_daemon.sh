#!/bin/sh
# ==============================================================================
# MAXNET Router OS — maxnet_device_daemon
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# ==============================================================================
# MAXNET ENTERPRISE USB DEVICE, VIRTUAL IP SLOT & TELEMETRY DAEMON
# Collision-Free Hub Slot Allocator | All-Port ADB/Tether Virtual IPs | Zero Hang
# ==============================================================================
# OpenWrt procd lacks oom_score_adj; drop inherited -500 before spawning adb/loop children.
echo 100 > "/proc/$$/oom_score_adj" 2>/dev/null || true

PIDFILE="/var/run/maxnet_device_daemon.pid"
LOCKDIR="/var/lock/maxnet_device_daemon.lock"
mkdir -p /var/run /var/lock 2>/dev/null || true
if ! mkdir "$LOCKDIR" 2>/dev/null; then
    _old_pid=$(cat "$PIDFILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$_old_pid" ] && [ "$_old_pid" != "$$" ] && kill -0 "$_old_pid" 2>/dev/null; then
        _pcmd=$(tr '\0' ' ' < "/proc/$_old_pid/cmdline" 2>/dev/null || true)
        case "$_pcmd" in *maxnet_device_daemon*) exit 0 ;; esac
    fi
    rm -rf "$LOCKDIR" 2>/dev/null || true
    mkdir "$LOCKDIR" 2>/dev/null || exit 0
fi
printf '%s\n' "$$" > "$PIDFILE" 2>/dev/null || true
cleanup_device_daemon() {
    rm -rf "$LOCKDIR" "$PIDFILE" 2>/dev/null || true
}
trap 'cleanup_device_daemon' EXIT
trap 'cleanup_device_daemon; exit 0' INT TERM

USB_JSON_FILE="/tmp/usb_devices.json"
USB_SLOT_TSV="/tmp/usb_slot_map.tsv"
USB_SLOT_JSON="/tmp/usb_slot_map.json"
TELEMETRY_FILE="/tmp/phone_telemetry.json"
STORAGE_STATUS_FILE="/tmp/storage_status.json"
MULTILINK_JSON_FILE="/tmp/multilink_status.json"
INITED_ADB_FILE="/tmp/adb_initialized_serials.tmp"
LAST_NFT_SIG=""

export HOME=/root
export ADB_VENDOR_KEYS=/root/.android
export ADB_MDNS_OPENSCREEN=0
has_usb_adb_iface_dev() {
    for _ic in /sys/bus/usb/devices/*/bInterfaceClass; do
        [ -r "$_ic" ] || continue
        [ "$(cat "$_ic" 2>/dev/null)" = "ff" ] || continue
        _d="${_ic%/bInterfaceClass}"
        [ "$(cat "$_d/bInterfaceSubClass" 2>/dev/null)" = "42" ] || continue
        [ "$(cat "$_d/bInterfaceProtocol" 2>/dev/null)" = "01" ] && return 0
    done
    return 1
}

# Start local adb server lazily only when a USB ADB device is actually attached (saves idle RAM/CPU)
ADB_RETRY_AFTER=0
ADB_BACKOFF=5
if has_usb_adb_iface_dev; then
    timeout 5 adb start-server >/dev/null 2>&1 || true
fi

get_friendly_model() {
    ser="$1"
    mfg="$2"
    prod="$3"
    clean_prod=$(echo "$prod" | sed 's/_Android//g; s/_/ /g')
    if [ -n "$clean_prod" ] && [ "$clean_prod" != "USB Device" ]; then
        echo "$clean_prod"
    elif [ -n "$mfg" ] && [ "$mfg" != "Generic" ] && [ "$mfg" != "Unknown" ]; then
        echo "$mfg Device"
    else
        echo "USB Device"
    fi
}

get_friendly_brand() {
    ser="$1"
    mfg="$2"
    if [ -n "$mfg" ] && [ "$mfg" != "Unknown" ] && [ "$mfg" != "Generic" ]; then
        echo "$mfg" | tr 'a-z' 'A-Z'
    else
        echo "GENERIC"
    fi
}

sanitize_name() {
    echo "$1" | sed 's/[^a-zA-Z0-9_-]/-/g' | sed 's/--*/-/g' | sed 's/^-//;s/-$//'
}

json_escape() {
    printf '%s' "$1" | tr '\000-\010\013\014\016-\037' ' ' | awk '
        BEGIN { ORS = "" }
        {
            gsub(/\\/, "\\\\")
            gsub(/"/, "\\\"")
            gsub(/\r/, "\\r")
            gsub(/\t/, "\\t")
            if (NR > 1) printf "\\n"
            printf "%s", $0
        }'
}

cleanup_legacy_virtual_aliases() {
    # Remove any legacy secondary .201-.209 aliases on br-lan from older builds
    local p_ip v_ip
    p_ip=$(ip -4 a show dev br-lan scope global primary 2>/dev/null | awk '/inet / {print $2; exit}' | cut -d/ -f1)
    for v_ip in $(ip -4 a show dev br-lan scope global secondary 2>/dev/null | awk '/inet / {print $2}'); do
        [ -n "$p_ip" ] && [ "${v_ip%%/*}" = "$p_ip" ] && continue
        case "${v_ip%%/*}" in
            *.20[1-9]) ip addr del "$v_ip" dev br-lan 2>/dev/null || true ;;
        esac
    done
    # Remove obsolete custom chain names if left over before nftables.d reload
    for ch in nat_output_usb_virtual filter_usb_virtual; do
        nft delete chain inet fw4 "$ch" 2>/dev/null || true
    done
    nft delete map inet fw4 usb_virtual_dnat 2>/dev/null || true
    nft delete set inet fw4 usb_virtual_ips 2>/dev/null || true
}

alloc_usb_slot() {
    # Usage: alloc_usb_slot <unique_key> <now_ts> <used_slots_csv>
    # Locks a serial/bus key to a deterministic free slot 1..64 in $USB_SLOT_TSV.
    local key="$1"
    local now_ts="$2"
    local used_csv="$3"

    touch "$USB_SLOT_TSV"
    local existing
    existing=$(awk -F'\t' -v k="$key" -v used="$used_csv" '
        $1 == k {
            s = $2 + 0
            if (s >= 1 && s <= 64 && index(used, "," s ",") == 0) {
                print s
                exit
            }
        }
    ' "$USB_SLOT_TSV" 2>/dev/null)

    if [ -n "$existing" ]; then
        awk -F'\t' -v OFS='\t' -v k="$key" -v s="$existing" -v now="$now_ts" '
            BEGIN { updated = 0 }
            $1 == k { print k, s, now; updated = 1; next }
            { print }
            END { if (!updated) print k, s, now }
        ' "$USB_SLOT_TSV" > "${USB_SLOT_TSV}.tmp" && mv "${USB_SLOT_TSV}.tmp" "$USB_SLOT_TSV"
        echo "$existing"
        return 0
    fi

    local chosen
    chosen=$(awk -F'\t' -v used="$used_csv" '
        { s = $2 + 0; if (s >= 1 && s <= 64) taken[s] = 1 }
        END {
            for (i = 1; i <= 64; i++) {
                if (!taken[i] && index(used, "," i ",") == 0) {
                    print i
                    exit
                }
            }
        }
    ' "$USB_SLOT_TSV" 2>/dev/null)
    [ -z "$chosen" ] && chosen=64

    awk -F'\t' -v OFS='\t' -v k="$key" -v s="$chosen" -v now="$now_ts" '
        $1 != k { print }
        END { print k, s, now }
    ' "$USB_SLOT_TSV" > "${USB_SLOT_TSV}.tmp" && mv "${USB_SLOT_TSV}.tmp" "$USB_SLOT_TSV"
    echo "$chosen"
}

prune_usb_slots() {
    local now_ts="$1"
    [ -f "$USB_SLOT_TSV" ] || return 0
    awk -F'\t' -v now="$now_ts" 'NF >= 3 && (now - ($3 + 0)) <= 15 { print }' "$USB_SLOT_TSV" > "${USB_SLOT_TSV}.tmp" \
        && mv "${USB_SLOT_TSV}.tmp" "$USB_SLOT_TSV"
}

sync_tether_policy_route() {
    local nif="$1"
    local peer="$2"
    local tbl_id="$3"
    local fwmark="$4"

    [ -z "$nif" ] || [ -z "$peer" ] || [ -z "$tbl_id" ] || [ -z "$fwmark" ] && return 0

    # Purge stale /32 host routes in this policy table before installing current peer
    ip route show table "$tbl_id" dev "$nif" 2>/dev/null | awk -v cur="$peer" '
        $1 ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ && $1 != cur { print $1 }
        $1 ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+\/32$/ && $1 != (cur "/32") { print $1 }
    ' | while read -r _old_peer; do
        ip route del "$_old_peer" dev "$nif" table "$tbl_id" 2>/dev/null || true
    done

    ip route replace "${peer}/32" dev "$nif" scope link table "$tbl_id" 2>/dev/null || true
    if ! ip route replace default via "$peer" dev "$nif" table "$tbl_id" 2>/dev/null; then
        case "$nif" in
            ppp*|wwan*|wg*|tun*)
                ip route replace default dev "$nif" table "$tbl_id" 2>/dev/null || true
                ;;
        esac
    fi

    local prio=$((200 + tbl_id - 100))
    if ! ip rule show 2>/dev/null | grep -qiE "fwmark ${fwmark} .*lookup ${tbl_id}$|fwmark ${fwmark} lookup ${tbl_id} "; then
        ip rule del fwmark "$fwmark" table "$tbl_id" priority "$prio" 2>/dev/null || true
        ip rule add fwmark "$fwmark" table "$tbl_id" priority "$prio" 2>/dev/null || true
    fi
}

sync_virtual_ip_network() {
    local op_mode="$1"
    local adb_set_elems="$2"
    local tether_dnat_elems="$3"
    local tether_mark_elems="$4"
    local lo_desired_csv="$5"
    local sig

    # In router/wisp mode route 10.200.0.0/24 via loopback (never br-lan) so local output DNAT/redirect works without spraying 253 FAILED ARPs on br-lan
    if [ "$op_mode" = "router" ] || [ "$op_mode" = "wisp" ]; then
        ip route del 10.200.0.0/24 dev br-lan 2>/dev/null || true
        ip route replace 10.200.0.0/24 dev lo scope link metric 900 2>/dev/null || true
    fi
    # Required for nftables `dnat ip to 127.0.0.1:15600` from br-lan (direct 127/8 spoofed traffic is dropped by input_usb_virtual_guard)
    if [ -d /proc/sys/net/ipv4/conf/br-lan ]; then
        _rln=$(cat /proc/sys/net/ipv4/conf/br-lan/route_localnet 2>/dev/null || echo 0)
        [ "$_rln" = "1" ] || sysctl -w net.ipv4.conf.br-lan.route_localnet=1 >/dev/null 2>&1 || true
    fi

    # Sync /32 loopback addresses for ADB-only devices (enables ICMP ping while TCP goes to :15600)
    for cur_lo in $(ip -4 -o addr show dev lo scope global 2>/dev/null | awk '$4 ~ /^10\.200\.0\./ {print $4}'); do
        cur_ip="${cur_lo%%/*}"
        case "$lo_desired_csv" in
            *",${cur_ip},"*) ;;
            *) ip addr del "$cur_lo" dev lo 2>/dev/null || true ;;
        esac
    done
    local old_ifs="$IFS"
    IFS=','
    for want_ip in $lo_desired_csv; do
        [ -z "$want_ip" ] && continue
        if ! ip -4 -o addr show dev lo 2>/dev/null | grep -qw "${want_ip}/32"; then
            ip addr add "${want_ip}/32" dev lo 2>/dev/null || true
        fi
    done
    IFS="$old_ifs"

    # Re-apply nftables sets/maps only when topology state changed or fw4 reload wiped sets/chains
    local _has_dnat_ch=1
    nft list chain inet fw4 dstnat_usb_virtual >/dev/null 2>&1 || _has_dnat_ch=0
    nft list chain inet fw4 output_usb_virtual >/dev/null 2>&1 || _has_dnat_ch=0
    nft list chain inet fw4 input_usb_virtual_guard >/dev/null 2>&1 || _has_dnat_ch=0
    sig="${adb_set_elems}|${tether_dnat_elems}|${tether_mark_elems}|${_has_dnat_ch}"
    if [ "$sig" = "$LAST_NFT_SIG" ] && [ "$_has_dnat_ch" -eq 1 ] && nft list set inet fw4 usb_adb_proxy_ips >/dev/null 2>&1; then
        return 0
    fi

    nft list set inet fw4 usb_adb_proxy_ips >/dev/null 2>&1 || return 0

    if [ "$_has_dnat_ch" -eq 0 ]; then
        if ! nft list chain inet fw4 dstnat_usb_virtual >/dev/null 2>&1; then
            nft -f - << 'NFT_CHAIN_EOF' >/dev/null 2>&1 || true
add chain inet fw4 dstnat_usb_virtual { type nat hook prerouting priority dstnat - 5; policy accept; }
add rule inet fw4 dstnat_usb_virtual iifname "br-lan" meta l4proto tcp ip daddr @usb_adb_proxy_ips dnat ip to 127.0.0.1:15600
add rule inet fw4 dstnat_usb_virtual iifname "br-lan" dnat ip to ip daddr map @usb_tether_dnat_map
NFT_CHAIN_EOF
        fi
        if ! nft list chain inet fw4 output_usb_virtual >/dev/null 2>&1; then
            nft -f - << 'NFT_CHAIN_EOF' >/dev/null 2>&1 || true
add chain inet fw4 output_usb_virtual { type nat hook output priority dstnat - 5; policy accept; }
add rule inet fw4 output_usb_virtual meta l4proto tcp ip daddr @usb_adb_proxy_ips dnat ip to 127.0.0.1:15600
add rule inet fw4 output_usb_virtual dnat ip to ip daddr map @usb_tether_dnat_map
NFT_CHAIN_EOF
        fi
        if ! nft list chain inet fw4 input_usb_virtual_guard >/dev/null 2>&1; then
            nft -f - << 'NFT_CHAIN_EOF' >/dev/null 2>&1 || true
add chain inet fw4 input_usb_virtual_guard { type filter hook input priority filter - 5; policy accept; }
add rule inet fw4 input_usb_virtual_guard iifname "br-lan" ip daddr 127.0.0.0/8 ct status dnat return
add rule inet fw4 input_usb_virtual_guard iifname "br-lan" ip daddr 127.0.0.0/8 drop
NFT_CHAIN_EOF
        fi
        if nft list chain inet fw4 dstnat_usb_virtual >/dev/null 2>&1 \
            && nft list chain inet fw4 output_usb_virtual >/dev/null 2>&1 \
            && nft list chain inet fw4 input_usb_virtual_guard >/dev/null 2>&1; then
            _has_dnat_ch=1
        fi
    fi

    {
        echo "flush set inet fw4 usb_adb_proxy_ips"
        echo "flush map inet fw4 usb_tether_dnat_map"
        echo "flush map inet fw4 usb_tether_mark_map"
        [ -n "$adb_set_elems" ] && echo "add element inet fw4 usb_adb_proxy_ips { $adb_set_elems }"
        [ -n "$tether_dnat_elems" ] && echo "add element inet fw4 usb_tether_dnat_map { $tether_dnat_elems }"
        [ -n "$tether_mark_elems" ] && echo "add element inet fw4 usb_tether_mark_map { $tether_mark_elems }"
    } > /tmp/usb_virtual_sync.nft

    if nft -f /tmp/usb_virtual_sync.nft >/dev/null 2>&1; then
        LAST_NFT_SIG="${adb_set_elems}|${tether_dnat_elems}|${tether_mark_elems}|${_has_dnat_ch}"
    fi
}

ensure_adb_server() {
    local now_ts="${1:-0}"
    if pidof adb >/dev/null 2>&1 || pgrep -x adb >/dev/null 2>&1; then
        ADB_BACKOFF=5
        ADB_RETRY_AFTER=0
        return 0
    fi
    if [ "$now_ts" -lt "$ADB_RETRY_AFTER" ] 2>/dev/null; then
        return 1
    fi
    if timeout 5 adb start-server >/dev/null 2>&1; then
        ADB_BACKOFF=5
        ADB_RETRY_AFTER=0
        return 0
    fi
    ADB_RETRY_AFTER=$((now_ts + ADB_BACKOFF))
    ADB_BACKOFF=$((ADB_BACKOFF * 2))
    [ "$ADB_BACKOFF" -gt 120 ] && ADB_BACKOFF=120
    return 1
}

ensure_adb_tcpip_port() {
    local _ser="$1"
    [ -z "$_ser" ] && return 0
    # Never invoke `adb tcpip 5555` automatically on USB attach/phone boot: restarting adbd
    # resets the USB gadget mid-tethering and leaves Android netd/rndis0 wedged.
    # LAN clients reach ADB over USB via maxnet_wsd (:15600 -> 127.0.0.1:5037 transport).
    grep -qxF -- "$_ser" "$INITED_ADB_FILE" 2>/dev/null || printf '%s\n' "$_ser" >> "$INITED_ADB_FILE"
}

cleanup_legacy_virtual_aliases

while true; do
    NOW_TS=$(date +%s 2>/dev/null || echo 0)
    ADB_RAW=""
    if ensure_adb_server "$NOW_TS"; then
        ADB_RAW=$(timeout 3 adb devices 2>/dev/null || true)
    fi
    ATTACHED_ADB=$(printf '%s\n' "$ADB_RAW" | awk 'NR>1 && $2=="device" {print $1}')
    UNAUTH_ADB=$(printf '%s\n' "$ADB_RAW" | awk 'NR>1 && $2=="unauthorized" {print $1}')
    OFFLINE_ADB=$(printf '%s\n' "$ADB_RAW" | awk 'NR>1 && $2=="offline" {print $1}')

    STORAGE_TOTAL="--"
    STORAGE_FREE="--"
    STORAGE_SHARE="\\\\\\\\10.0.0.1\\\\Pendrive"
    STORAGE_MOUNTED=false
    if [ -f "$STORAGE_STATUS_FILE" ]; then
        _stor_info=$(jq -r '(.drives[0].total_space // "--"), (.drives[0].free_space // "--"), (.drives[0].share_path // "\\\\10.0.0.1\\Pendrive")' "$STORAGE_STATUS_FILE" 2>/dev/null || true)
        if [ -n "$_stor_info" ]; then
            {
                IFS= read -r STORAGE_TOTAL || STORAGE_TOTAL="--"
                IFS= read -r STORAGE_FREE || STORAGE_FREE="--"
                IFS= read -r STORAGE_SHARE || STORAGE_SHARE='\\10.0.0.1\Pendrive'
            } <<EOF
$_stor_info
EOF
            [ -z "$STORAGE_TOTAL" ] && STORAGE_TOTAL="--"
            [ -z "$STORAGE_FREE" ] && STORAGE_FREE="--"
            [ -z "$STORAGE_SHARE" ] && STORAGE_SHARE='\\10.0.0.1\Pendrive'
        fi
        [ "$STORAGE_TOTAL" != "--" ] && [ "$STORAGE_TOTAL" != "null" ] && STORAGE_MOUNTED=true
    fi

    # Resolve router LAN IP & operation mode once per tick cleanly
    op_mode=$(uci -q get maxnet_mesh.local.mode || echo "router")
    router_lan_ip=$(ubus -t 2 call network.interface.lan status 2>/dev/null | jsonfilter -e '@["ipv4-address"][0].address' 2>/dev/null)
    [ -z "$router_lan_ip" ] && router_lan_ip=$(ip -4 a show dev br-lan scope global primary 2>/dev/null | awk '/inet / {print $2; exit}' | cut -d/ -f1)
    [ -z "$router_lan_ip" ] && router_lan_ip=$(uci -q get network.lan.ipaddr 2>/dev/null | awk '{print $1}' | cut -d/ -f1)
    [ -z "$router_lan_ip" ] && router_lan_ip="10.0.0.1"

    DEVICE_LIST_JSON="["
    SLOT_JSON_ENTRIES=""
    first=1
    slot_first=1
    PRIMARY_CELL_SERIAL=""
    PRIMARY_VIRT_IP="$router_lan_ip"
    SEEN_KEYS=","
    SEEN_SLOTS=","
    ADB_PROXY_ELEMS=""
    TETHER_DNAT_ELEMS=""
    TETHER_MARK_ELEMS=""
    LO_DESIRED=","

    mkdir -p /tmp/hosts
    rm -f /tmp/hosts/devices.hosts.tmp 2>/dev/null

    for d in /sys/bus/usb/devices/*; do
        [ -f "$d/speed" ] || continue
        b=$(basename "$d")
        case "$b" in usb*|*:*) continue ;; esac
        cls=$(cat "$d/bDeviceClass" 2>/dev/null)
        [ "$cls" = "09" ] && continue

        spd=$(cat "$d/speed" 2>/dev/null || echo 0)
        spd_int=$(printf '%s' "$spd" | awk '{print int($1+0)}' 2>/dev/null || echo 0)
        case "$spd_int" in ''|*[!0-9]*) spd_int=0 ;; esac
        mfg=$(cat "$d/manufacturer" 2>/dev/null || echo "Unknown")
        prod=$(cat "$d/product" 2>/dev/null || echo "USB Device")
        ser=$(cat "$d/serial" 2>/dev/null || echo "")

        # Physical port label from USB topology (downstream hub port index)
        if echo "$b" | grep -q '\.'; then
            port=$(echo "$b" | awk -F. '{print $NF}' | tr -cd '0-9')
        elif echo "$b" | grep -q '-'; then
            port=$(echo "$b" | awk -F- '{print $NF}' | tr -cd '0-9')
        else
            port=1
        fi
        [ -z "$port" ] && port=1

        std="USB 2.0"
        color="black"
        [ "$spd_int" -ge 10000 ] && { std="USB 3.1"; color="blue"; }
        [ "$spd_int" -ge 5000 ] && [ "$spd_int" -lt 10000 ] && { std="USB 3.0"; color="blue"; }
        [ "$spd_int" -le 12 ] && { std="USB 1.1"; color="white"; }
        spd="$spd_int"

        # Detect USB network interface (usb*, ncm*, rndis*, wwan*) and capabilities
        has_tether=false
        has_adb_if=false
        has_storage=false
        has_mtp=false
        net_if=""

        for u in /sys/class/net/usb* /sys/class/net/ncm* /sys/class/net/rndis* /sys/class/net/wwan*; do
            [ -d "$u" ] || continue
            if readlink -f "$u" 2>/dev/null | grep -q "/$b/"; then
                net_if=$(basename "$u")
                has_tether=true
                break
            fi
        done

        for iface in "$d"/$b:*; do
            [ -d "$iface" ] || continue
            icls=$(cat "$iface/bInterfaceClass" 2>/dev/null)
            isub=$(cat "$iface/bInterfaceSubClass" 2>/dev/null)
            ipro=$(cat "$iface/bInterfaceProtocol" 2>/dev/null)

            [ "$icls" = "e0" ] && has_tether=true
            [ "$icls" = "02" ] && { [ "$isub" = "06" ] || [ "$isub" = "0d" ] || [ "$isub" = "0e" ]; } && has_tether=true
            [ "$icls" = "ff" ] && [ "$isub" = "42" ] && [ "$ipro" = "01" ] && has_adb_if=true
            [ "$icls" = "08" ] && has_storage=true
            [ "$icls" = "06" ] && has_mtp=true
        done

        # Check ADB authorization state
        adb_ok=false
        adb_st="none"
        if [ -n "$ser" ]; then
            if printf '%s\n' "$ATTACHED_ADB" | grep -qxF -- "$ser" 2>/dev/null; then
                adb_ok=true
                adb_st="device"
            elif printf '%s\n' "$UNAUTH_ADB" | grep -qxF -- "$ser" 2>/dev/null; then
                adb_st="unauthorized"
            elif printf '%s\n' "$OFFLINE_ADB" | grep -qxF -- "$ser" 2>/dev/null; then
                adb_st="offline"
            fi
        fi

        has_adb_detected=false
        if [ "$has_adb_if" = "true" ] || [ "$adb_st" != "none" ]; then
            has_adb_detected=true
        fi

        # Determine device type: classify phones cleanly even when mass-storage CD/MTP coexists
        if [ "$has_tether" = "true" ] || [ "$adb_ok" = "true" ] || [ "$has_adb_if" = "true" ]; then
            dev_type="phone"
        elif [ "$has_storage" = "true" ] || ls "$d"/$b:*/*/host*/target*/block/sd* >/dev/null 2>&1; then
            dev_type="storage"
        else
            dev_type="generic"
        fi

        brand=$(get_friendly_brand "$ser" "$mfg")
        model=$(get_friendly_model "$ser" "$mfg" "$prod")
        clean_model=$(sanitize_name "$model")
        [ -z "$clean_model" ] && clean_model="device"

        real_ip=""
        phone_peer_ip=""
        slot=0
        virt_ip="$router_lan_ip"
        adb_connect=""

        if [ "$dev_type" = "storage" ]; then
            real_ip="$router_lan_ip"
            hostname="storage-${clean_model}.lan"
            virt_ip="$router_lan_ip"
            if [ "$op_mode" = "router" ] || [ "$op_mode" = "wisp" ]; then
                echo "$router_lan_ip $hostname smb.lan disk.lan pendrive.lan" >> /tmp/hosts/devices.hosts.tmp
            fi
        else
            # Deterministic collision-free slot allocation across multi-bus USB hubs
            if [ -n "$ser" ]; then
                dev_key="ser:${ser}"
            else
                dev_key="bus:${b}"
            fi
            case "$SEEN_KEYS" in
                *",${dev_key},"*) dev_key="bus:${b}" ;;
            esac
            SEEN_KEYS="${SEEN_KEYS}${dev_key},"

            slot=$(alloc_usb_slot "$dev_key" "$NOW_TS" "$SEEN_SLOTS")
            SEEN_SLOTS="${SEEN_SLOTS}${slot},"
            virt_ip="10.200.0.${slot}"
            adb_connect="${virt_ip}:5555"

            if [ -n "$net_if" ]; then
                router_usb_ip=$(ip -4 a show dev "$net_if" 2>/dev/null | awk '/inet / {print $2; exit}' | cut -d/ -f1)
                phone_peer_ip=$(ip route show table all dev "$net_if" 2>/dev/null | awk '/^default/ {for(i=1;i<=NF;i++) if($i=="via"){print $(i+1); exit}}')
                if [ -z "$phone_peer_ip" ]; then
                    _unsec="wan_usb"
                    case "$net_if" in
                        usb[1-5]) _unsec="wan_usb${net_if#usb}" ;;
                    esac
                    phone_peer_ip=$(ubus -t 1 call "network.interface.${_unsec}" status 2>/dev/null | jq -r '[.route[]?, .inactive.route[]?] | map(select(.target == "0.0.0.0" and (.nexthop // "") != "")) | .[0].nexthop // empty' 2>/dev/null)
                fi
                # Fall back to active private/CGNAT ARP/neigh peer only (never FAILED public IPs)
                [ -z "$phone_peer_ip" ] && phone_peer_ip=$(ip neigh show dev "$net_if" 2>/dev/null | awk -v self="$router_usb_ip" '
                    $1 ~ /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.)/ && $1 != self && $NF ~ /^(REACHABLE|STALE|DELAY|PROBE|PERMANENT)$/ { print $1; exit }
                ')
                [ -z "$phone_peer_ip" ] && phone_peer_ip=$(awk -v d="$net_if" -v self="$router_usb_ip" '
                    $6 == d && $3 != "0x0" && $1 != self && $1 ~ /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.)/ { print $1; exit }
                ' /proc/net/arp 2>/dev/null)
                real_ip="${phone_peer_ip:-$router_usb_ip}"
                [ -z "$real_ip" ] && real_ip="DHCP"
                hostname="${net_if}-${clean_model}.lan"
            else
                real_ip="--"
                hostname="adb${slot}-${clean_model}.lan"
            fi

            if [ "$op_mode" = "router" ] || [ "$op_mode" = "wisp" ]; then
                echo "$virt_ip $hostname adb-${slot}.lan usb-slot-${slot}.lan" >> /tmp/hosts/devices.hosts.tmp
            fi

            # Policy routing & nftables dispatch registration
            has_dnat=0
            if [ -n "$net_if" ] && [ -n "$phone_peer_ip" ] && echo "$phone_peer_ip" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$'; then
                case "$net_if" in
                    usb0) tbl_id=100 ;;
                    usb1) tbl_id=101 ;;
                    usb2) tbl_id=102 ;;
                    usb3) tbl_id=103 ;;
                    usb4) tbl_id=104 ;;
                    usb5) tbl_id=105 ;;
                    *) tbl_id=$((106 + (slot % 10))) ;;
                esac
                fwmark=$(printf '0x%x' $((0x200 + tbl_id - 99)))
                sync_tether_policy_route "$net_if" "$phone_peer_ip" "$tbl_id" "$fwmark"
                [ -n "$TETHER_DNAT_ELEMS" ] && TETHER_DNAT_ELEMS="${TETHER_DNAT_ELEMS}, "
                TETHER_DNAT_ELEMS="${TETHER_DNAT_ELEMS}${virt_ip} : ${phone_peer_ip}"
                [ -n "$TETHER_MARK_ELEMS" ] && TETHER_MARK_ELEMS="${TETHER_MARK_ELEMS}, "
                TETHER_MARK_ELEMS="${TETHER_MARK_ELEMS}${virt_ip} : ${fwmark}"
                has_dnat=1
            fi

            if [ "$adb_ok" = "true" ] && [ -n "$ser" ]; then
                ensure_adb_tcpip_port "$ser" "$net_if"
                [ -n "$ADB_PROXY_ELEMS" ] && ADB_PROXY_ELEMS="${ADB_PROXY_ELEMS}, "
                ADB_PROXY_ELEMS="${ADB_PROXY_ELEMS}${virt_ip}"

                safe_ser=$(json_escape "$ser")
                slot_entry="\"${virt_ip}\":{\"serial\":\"${safe_ser}\",\"slot\":${slot},\"virtual_ip\":\"${virt_ip}\",\"adb_enabled\":true,\"port\":${port}}"
                [ "$slot_first" -eq 0 ] && SLOT_JSON_ENTRIES="${SLOT_JSON_ENTRIES},"
                SLOT_JSON_ENTRIES="${SLOT_JSON_ENTRIES}${slot_entry}"
                slot_first=0
            fi

            if [ "$has_dnat" -eq 0 ] && { [ "$adb_ok" = "true" ] || [ "$has_adb_detected" = "true" ] || [ -n "$ser" ]; }; then
                LO_DESIRED="${LO_DESIRED}${virt_ip},"
            fi
        fi

        # Check internet state from multilink status
        has_internet=false
        internet_status="No Internet"
        if [ -n "$net_if" ] && [ -f "$MULTILINK_JSON_FILE" ]; then
            link_st=$(jq -r --arg id "$net_if" '.links[] | select(.id == $id) | .status' "$MULTILINK_JSON_FILE" 2>/dev/null)
            if [ "$link_st" = "CONNECTED" ]; then
                has_internet=true
                internet_status="Online (Tethered)"
                if [ -z "$PRIMARY_CELL_SERIAL" ] && [ "$adb_ok" = "true" ]; then
                    PRIMARY_CELL_SERIAL="$ser"
                    PRIMARY_VIRT_IP="$virt_ip"
                fi
            fi
        fi

        # Telephony, Battery & SIM status per connected device (bounded with timeout 2)
        dev_battery_pct="null"
        dev_battery_temp="null"
        dev_has_sim=false
        dev_operator="--"
        dev_net_type="--"
        dev_band="--"
        if [ "$dev_type" = "phone" ] && [ "$adb_ok" = "true" ] && [ -n "$ser" ]; then
            phone_info=$(timeout 2 adb -s "$ser" shell '
lvl=$(dumpsys battery 2>/dev/null | grep -m 1 "  level:" | awk "{print \$2}")
[ -z "$lvl" ] && lvl=$(cat /sys/class/power_supply/battery/capacity 2>/dev/null)
temp=$(dumpsys battery 2>/dev/null | grep -m 1 "  temperature:" | awk "{print \$2}")
sim_st=$(getprop gsm.sim.state 2>/dev/null)
oper=$(getprop gsm.sim.operator.alpha 2>/dev/null)
net=$(getprop gsm.network.type 2>/dev/null)
echo "$lvl|$temp|$sim_st|$oper|$net"
' 2>/dev/null)
            raw_lvl=$(echo "$phone_info" | awk -F'|' '{print $1}' | tr -d '\r\n ' | grep -oE '^[0-9]+')
            raw_temp=$(echo "$phone_info" | awk -F'|' '{print $2}' | tr -d '\r\n ' | grep -oE '^[0-9]+')
            sim_st=$(echo "$phone_info" | awk -F'|' '{print $3}' | tr -d '\r')
            sim_oper=$(echo "$phone_info" | awk -F'|' '{print $4}' | tr -d '\r' | sed 's/^,//;s/,$//')
            sim_net=$(echo "$phone_info" | awk -F'|' '{print $5}' | tr -d '\r' | sed 's/^Unknown,//;s/,Unknown$//;s/^,//')

            [ -n "$raw_lvl" ] && dev_battery_pct="$raw_lvl"
            if [ -n "$raw_temp" ]; then
                if [ "$raw_temp" -gt 100 ]; then
                    dev_battery_temp=$(awk "BEGIN {printf \"%.1f\", $raw_temp/10}")
                else
                    dev_battery_temp="$raw_temp.0"
                fi
            fi

            if echo "$sim_st" | grep -qi -E 'LOADED|READY'; then
                dev_has_sim=true
                [ -n "$sim_oper" ] && dev_operator="$sim_oper" || dev_operator="Cellular"
                if echo "$sim_net" | grep -qi 'NR'; then
                    dev_net_type="5G SA"
                    dev_band="5G NR"
                elif echo "$sim_net" | grep -qi 'LTE'; then
                    dev_net_type="4G LTE"
                    dev_band="LTE-A"
                elif [ -n "$sim_net" ]; then
                    dev_net_type="$sim_net"
                    dev_band="Cellular"
                else
                    dev_net_type="Cellular"
                    dev_band="Cellular"
                fi
            else
                dev_has_sim=false
                dev_operator="No SIM"
                dev_net_type="No SIM"
                dev_band="--"
            fi
        elif [ "$dev_type" = "phone" ]; then
            [ "$has_internet" = "true" ] && dev_net_type="USB Tether"
        fi

        cur_total="--"
        cur_free="--"
        cur_mounted=false
        cur_mount_point=""
        cur_share=""
        cur_smb_running=false
        if [ "$dev_type" = "storage" ]; then
            cur_total="$STORAGE_TOTAL"
            cur_free="$STORAGE_FREE"
            cur_mounted="$STORAGE_MOUNTED"
            cur_mount_point="/mnt/storage"
            cur_share="$STORAGE_SHARE"
            [ -z "$cur_share" ] && cur_share="\\\\${router_lan_ip}\\sda1"
            cur_smb_running=$(pgrep smbd >/dev/null 2>&1 && echo true || echo false)
        fi

        safe_share=$(json_escape "$cur_share")
        safe_model=$(json_escape "$model")
        safe_prod=$(json_escape "$prod")
        safe_mfg=$(json_escape "$mfg")
        safe_ser=$(json_escape "$ser")
        safe_oper=$(json_escape "$dev_operator")

        net_link_spd=0
        if [ -n "$net_if" ] && [ -r "/sys/class/net/$net_if/speed" ]; then
            _nls=$(cat "/sys/class/net/$net_if/speed" 2>/dev/null | tr -cd '0-9-')
            case "$_nls" in ''|'-1'|*[!0-9]*) net_link_spd=0 ;; *) net_link_spd="$_nls" ;; esac
        fi

        item="{\"bus\":\"$b\",\"port\":$port,\"slot\":$slot,\"serial\":\"$safe_ser\",\"brand\":\"$brand\",\"model\":\"$safe_model\",\"raw_model\":\"$safe_prod\",\"manufacturer\":\"$safe_mfg\",\"hostname\":\"$hostname\",\"virtual_ip\":\"$virt_ip\",\"adb_connect\":\"$adb_connect\",\"status\":\"online\",\"status_color\":\"green\",\"last_seen_sec\":0,\"speed_mbps\":$spd,\"bus_speed_mbps\":$spd,\"link_speed_mbps\":$net_link_spd,\"standard\":\"$std\",\"color\":\"$color\",\"is_wan\":$has_internet,\"ip\":\"$virt_ip\",\"dhcp_ip\":\"$real_ip\",\"lan_ip\":\"$router_lan_ip\",\"adb_enabled\":$adb_ok,\"adb_status\":\"$adb_st\",\"has_sim\":$dev_has_sim,\"operator\":\"$safe_oper\",\"network\":\"$dev_net_type\",\"band\":\"$dev_band\",\"battery_pct\":$dev_battery_pct,\"battery_temp_c\":${dev_battery_temp:-null},\"device_type\":\"$dev_type\",\"has_tethering\":$has_tether,\"has_adb\":$has_adb_detected,\"has_mtp\":$has_mtp,\"has_storage\":$has_storage,\"has_internet\":$has_internet,\"internet_status\":\"$internet_status\",\"net_interface\":\"$net_if\",\"mounted\":$cur_mounted,\"smb_running\":$cur_smb_running,\"mount_point\":\"$cur_mount_point\",\"total_space\":\"$cur_total\",\"free_space\":\"$cur_free\",\"share_path\":\"$safe_share\"}"

        [ "$first" -eq 0 ] && DEVICE_LIST_JSON="$DEVICE_LIST_JSON,"
        DEVICE_LIST_JSON="$DEVICE_LIST_JSON$item"
        first=0
    done
    DEVICE_LIST_JSON="$DEVICE_LIST_JSON]"

    # Write atomic ADB Virtual IP slot lookup JSON for maxnet_wsd (:15600)
    printf '{"slots":{%s}}\n' "$SLOT_JSON_ENTRIES" > "${USB_SLOT_JSON}.tmp"
    mv "${USB_SLOT_JSON}.tmp" "$USB_SLOT_JSON"

    prune_usb_slots "$NOW_TS"
    sync_virtual_ip_network "$op_mode" "$ADB_PROXY_ELEMS" "$TETHER_DNAT_ELEMS" "$TETHER_MARK_ELEMS" "$LO_DESIRED"

    # Sort deterministically by slot then port
    SORTED_JSON=$(echo "$DEVICE_LIST_JSON" | jq 'sort_by(.slot, .port)' 2>/dev/null)
    [ -n "$SORTED_JSON" ] && DEVICE_LIST_JSON="$SORTED_JSON"

    # Update dynamic dnsmasq hosts atomically
    if [ -f /tmp/hosts/devices.hosts.tmp ]; then
        if ! cmp -s /tmp/hosts/devices.hosts.tmp /tmp/hosts/devices.hosts 2>/dev/null; then
            mv /tmp/hosts/devices.hosts.tmp /tmp/hosts/devices.hosts
            killall -HUP dnsmasq 2>/dev/null
        else
            rm -f /tmp/hosts/devices.hosts.tmp
        fi
    elif [ -f /tmp/hosts/devices.hosts ] && [ -s /tmp/hosts/devices.hosts ]; then
        > /tmp/hosts/devices.hosts
        killall -HUP dnsmasq 2>/dev/null
    fi

    if [ -f "$INITED_ADB_FILE" ]; then
        : > "${INITED_ADB_FILE}.tmp.$$"
        while IFS= read -r s; do
            [ -n "$s" ] && printf '%s\n' "$ATTACHED_ADB" | grep -qxF -- "$s" && printf '%s\n' "$s" >> "${INITED_ADB_FILE}.tmp.$$"
        done < "$INITED_ADB_FILE"
        mv -f "${INITED_ADB_FILE}.tmp.$$" "$INITED_ADB_FILE"
    fi

    echo "$DEVICE_LIST_JSON" > "$USB_JSON_FILE.tmp"
    mv "$USB_JSON_FILE.tmp" "$USB_JSON_FILE"

    if [ -z "$PRIMARY_CELL_SERIAL" ]; then
        PRIMARY_CELL_SERIAL=$(echo "$ATTACHED_ADB" | head -n 1)
        [ -n "$PRIMARY_CELL_SERIAL" ] && PRIMARY_VIRT_IP=$(echo "$DEVICE_LIST_JSON" | jq -r --arg s "$PRIMARY_CELL_SERIAL" '.[] | select(.serial == $s) | .virtual_ip' 2>/dev/null | head -n 1)
        [ -z "$PRIMARY_VIRT_IP" ] && PRIMARY_VIRT_IP="$router_lan_ip"
    fi

    if [ -n "$PRIMARY_CELL_SERIAL" ] && [ ! -s "$TELEMETRY_FILE" ]; then
        TEL_RAW=$(timeout 3 adb -s "$PRIMARY_CELL_SERIAL" shell '
echo "===MODEL==="; getprop ro.product.model
echo "===BRAND==="; getprop ro.product.brand
echo "===OS==="; getprop ro.build.version.release
echo "===SDK==="; getprop ro.build.version.sdk
echo "===BATT_LVL==="; dumpsys battery 2>/dev/null | grep -m 1 "  level:" | awk "{print \$2}"
echo "===BATT_TEMP==="; dumpsys battery 2>/dev/null | grep -m 1 "  temperature:" | awk "{print \$2}"
echo "===BATT_VOLT==="; dumpsys battery 2>/dev/null | grep -m 1 "  voltage:" | awk "{print \$2}"
echo "===OPERATOR==="; getprop gsm.sim.operator.alpha
echo "===NETWORK==="; getprop gsm.network.type
' 2>/dev/null)

        t_model=$(echo "$TEL_RAW" | awk '/===MODEL===/{getline; print}' | head -n 1)
        t_brand=$(echo "$TEL_RAW" | awk '/===BRAND===/{getline; print}' | head -n 1 | tr 'a-z' 'A-Z')
        t_os=$(echo "$TEL_RAW" | awk '/===OS===/{getline; print}' | head -n 1)
        t_sdk=$(echo "$TEL_RAW" | awk '/===SDK===/{getline; print}' | tr -cd '0-9' | head -n 1)
        t_lvl=$(echo "$TEL_RAW" | awk '/===BATT_LVL===/{getline; print}' | grep -oE '^[0-9]+' | head -n 1)
        [ -z "$t_lvl" ] && t_lvl=100
        t_raw_temp=$(echo "$TEL_RAW" | awk '/===BATT_TEMP===/{getline; print}' | grep -oE '^[0-9]+' | head -n 1)
        if [ -n "$t_raw_temp" ] && [ "$t_raw_temp" -gt 0 ]; then
            t_temp=$(awk -v t="$t_raw_temp" 'BEGIN {printf "%.1f", t/10}')
        else
            t_temp="35.0"
        fi
        t_volt=$(echo "$TEL_RAW" | awk '/===BATT_VOLT===/{getline; print}' | grep -oE '^[0-9]+' | head -n 1)
        [ -z "$t_volt" ] && t_volt=4100
        t_oper=$(echo "$TEL_RAW" | awk '/===OPERATOR===/{getline; print}' | head -n 1)
        [ -z "$t_oper" ] && t_oper="Cellular"
        t_net=$(echo "$TEL_RAW" | awk '/===NETWORK===/{getline; print}' | awk -F',' '{print $1}' | head -n 1)
        [ -z "$t_net" ] && t_net="5G SA"

        jq -cn \
          --arg device_id "$PRIMARY_CELL_SERIAL" \
          --arg lan_ip "$PRIMARY_VIRT_IP" \
          --arg model "$t_brand $t_model" \
          --arg os "Android $t_os" \
          --arg sdk "$t_sdk" \
          --argjson lvl "${t_lvl:-100}" \
          --argjson temp "${t_temp:-35.0}" \
          --argjson volt "${t_volt:-4100}" \
          --argjson has_sim "$([ -n "$t_oper" ] && [ "$t_oper" != "--" ] && echo true || echo false)" \
          --arg oper "$t_oper" \
          --arg net "$t_net" \
          '{
            connected:true,
            device_id:$device_id,
            has_sim:true,
            lan_ip:$lan_ip,
            model:$model,
            os:$os,
            sdk:$sdk,
            battery:{level:$lvl,status:"Normal",temp_c:$temp,voltage_mv:$volt},
            cpu:{temp_c:$temp},
            cellular:{has_sim:$has_sim,operator:$oper,network:$net,band:"--",frequency:"--",pci:0,arfcn:"--",rsrp_dbm:0,sinr_db:0,bars:0}
          }' > "$TELEMETRY_FILE.tmp" && mv -f "$TELEMETRY_FILE.tmp" "$TELEMETRY_FILE"
    fi

    # Cut idle fork churn (~50%) while capping non-hotplug USB/ADB polling latency at 10s;
    # no hotplug.d/usb trigger is currently wired for maxnet_device_daemon.sh.
    sleep 10
done
