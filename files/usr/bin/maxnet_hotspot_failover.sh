#!/bin/sh
# ==============================================================================
# MAXNET Router OS — maxnet_hotspot_failover
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# MaxNet Multi-Hotspot Auto-Failover Daemon (Repeater / WISP mode)
# OpenWrt procd lacks oom_score_adj; drop inherited -500/-1000 so OOM killer can act cleanly.
echo 100 > "/proc/$$/oom_score_adj" 2>/dev/null || true
# Lightweight POSIX ash — zero jq regex, zero background CPU outside repeater/wisp mode.

CONF_FILE="/etc/maxnet_wifi_hotspots.json"
LOG_FILE="/tmp/maxnet_hotspot_failover.log"
LOCK_DIR="/tmp/maxnet_hotspot_switch.lock"
LOCK_PID_FILE="${LOCK_DIR}/pid"
FAIL_COUNTS_FILE="/tmp/maxnet_hotspot_fail_counts"
MAX_LOG_BYTES=16384
MISS_THRESHOLD=2
MIN_SWITCH_GAP=25
RETRY_SAME_BACKOFF=45
_US=$(printf '\037')

acquire_switch_lock() {
    if mkdir "$LOCK_DIR" 2>/dev/null; then
        printf '%s\n' "$$" > "$LOCK_PID_FILE" 2>/dev/null || true
        return 0
    fi
    local old_pid="" ocmd="" now_s=0 mt_s=0
    [ -f "$LOCK_PID_FILE" ] && old_pid=$(cat "$LOCK_PID_FILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
        ocmd=$(tr '\0' ' ' < "/proc/${old_pid}/cmdline" 2>/dev/null || true)
        case "$ocmd" in *maxnet_hotspot_failover*) return 1 ;; esac
    elif [ -z "$old_pid" ]; then
        now_s=$(date +%s 2>/dev/null || echo 0)
        mt_s=$(stat -c '%Y' "$LOCK_DIR" 2>/dev/null || date -r "$LOCK_DIR" +%s 2>/dev/null || echo 0)
        case "$mt_s" in ''|*[!0-9]*) mt_s=0 ;; esac
        if [ "$now_s" -gt 0 ] && [ "$mt_s" -gt 0 ] && [ $((now_s - mt_s)) -lt 30 ]; then
            return 1
        fi
    fi
    rm -rf "$LOCK_DIR" 2>/dev/null || true
    mkdir "$LOCK_DIR" 2>/dev/null || return 1
    printf '%s\n' "$$" > "$LOCK_PID_FILE" 2>/dev/null || true
    return 0
}

release_switch_lock() {
    local owner=""
    [ -f "$LOCK_PID_FILE" ] && owner=$(cat "$LOCK_PID_FILE" 2>/dev/null | tr -dc '0-9')
    if [ -z "$owner" ] || [ "$owner" = "$$" ]; then
        rm -rf "$LOCK_DIR" 2>/dev/null || true
    fi
}

get_profile_fail_info() {
    local pid="$1"
    [ -r "$FAIL_COUNTS_FILE" ] || { printf '0 0'; return 0; }
    awk -F'\037' -v id="$pid" '$1 == id { printf "%d %d", $2+0, $3+0; found=1; exit } END { if (!found) printf "0 0" }' "$FAIL_COUNTS_FILE" 2>/dev/null
}

set_profile_fail_info() {
    local pid="$1" cnt="$2" ts="$3"
    [ -n "$pid" ] || return 0
    touch "$FAIL_COUNTS_FILE" 2>/dev/null || true
    awk -F'\037' -v OFS='\037' -v id="$pid" -v c="$cnt" -v t="$ts" '
        $1 == id { next }
        NF >= 3 { print }
        END { if (c + 0 > 0) print id, c, t }
    ' "$FAIL_COUNTS_FILE" > "${FAIL_COUNTS_FILE}.tmp.$$" 2>/dev/null && mv -f "${FAIL_COUNTS_FILE}.tmp.$$" "$FAIL_COUNTS_FILE" 2>/dev/null || rm -f "${FAIL_COUNTS_FILE}.tmp.$$" 2>/dev/null
}

log_msg() {
    local ts msg="$1" sz
    ts=$(date '+%Y-%m-%d %H:%M:%S' 2>/dev/null || echo "-")
    if [ -f "$LOG_FILE" ]; then
        sz=$(wc -c < "$LOG_FILE" 2>/dev/null || echo 0)
        if [ "${sz:-0}" -gt "$MAX_LOG_BYTES" ] 2>/dev/null; then
            tail -n 60 "$LOG_FILE" > "${LOG_FILE}.tmp" 2>/dev/null && mv -f "${LOG_FILE}.tmp" "$LOG_FILE" 2>/dev/null || rm -f "${LOG_FILE}.tmp" 2>/dev/null
        fi
    fi
    printf '[%s] %s\n' "$ts" "$msg" >> "$LOG_FILE" 2>/dev/null || true
    logger -t maxnet_hotspot "$msg" 2>/dev/null || true
}

derive_local_mac() {
    local base="$1" xor_last="$2" b0 b1 b2 b3 b4 b5 nb0 nb5
    [ -n "$base" ] || return 1
    IFS=: read -r b0 b1 b2 b3 b4 b5 <<EOF_MAC
$(printf '%s' "$base" | tr 'A-Z' 'a-z')
EOF_MAC
    [ -n "$b5" ] || return 1
    nb0=$(( (0x$b0 & 254) | 2 ))
    nb5=$(( 0x$b5 ^ xor_last ))
    printf '%02x:%s:%s:%s:%s:%02x' "$nb0" "$b1" "$b2" "$b3" "$b4" "$nb5"
}

resolve_radios() {
    R2G_DEV=""
    R5G_DEV=""
    local _r _b
    for _r in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device$/\1/p'); do
        _b=$(uci -q get "wireless.${_r}.band" 2>/dev/null || echo "")
        [ "$_b" = "2g" ] && [ -z "$R2G_DEV" ] && R2G_DEV="$_r"
        [ "$_b" = "5g" ] && [ -z "$R5G_DEV" ] && R5G_DEV="$_r"
    done
    [ -n "$R2G_DEV" ] && [ "$R2G_DEV" = "$R5G_DEV" ] && R2G_DEV=""
}

is_sta_connected() {
    local wstat wup sta_if link_out
    if [ "$(uci -q get wireless.wwan.disabled 2>/dev/null || echo 0)" = "1" ]; then
        return 1
    fi
    if [ -z "$(uci -q get wireless.wwan.ssid 2>/dev/null || true)" ]; then
        return 1
    fi
    if command -v iw >/dev/null 2>&1; then
        sta_if=$(iw dev 2>/dev/null | awk '
            /^[ \t]*Interface / { iface=$2 }
            /type managed/ { print iface; exit }
        ')
        if [ -n "$sta_if" ]; then
            link_out=$(iw dev "$sta_if" link 2>/dev/null || true)
            case "$link_out" in
                "Connected to "*) return 0 ;;
            esac
        fi
    fi
    wstat=$(ubus -t 2 call network.interface.wwan status 2>/dev/null || true)
    wup=$(printf '%s' "$wstat" | jq -r '.up // false' 2>/dev/null || echo "false")
    [ "$wup" = "true" ] && return 0
    return 1
}

scan_visible_ssids() {
    # Outputs lines: <ssid>|<freq_mhz>|<signal_dbm>
    local seen_phys=" " scan_devs="" phy_dir phy chosen dev wdev raw="" out=""
    if ! command -v iw >/dev/null 2>&1; then
        return 0
    fi
    for phy_dir in /sys/class/ieee80211/phy*; do
        [ -d "$phy_dir" ] || continue
        phy=$(basename "$phy_dir")
        case "$seen_phys" in *" $phy "*) continue ;; esac
        chosen=""
        for dev in $(iw dev 2>/dev/null | awk -v target="$phy" '
            /^phy#/ { cur="phy" substr($0,5) }
            /^[ \t]*Interface / { if (cur == target) print $2 }
        '); do
            if ip link show "$dev" 2>/dev/null | grep -q "UP"; then
                if iw dev "$dev" info 2>/dev/null | grep -q "type managed"; then
                    chosen="$dev"
                    break
                fi
                [ -z "$chosen" ] && chosen="$dev"
            fi
        done
        if [ -n "$chosen" ]; then
            scan_devs="$scan_devs $chosen"
            seen_phys="${seen_phys}${phy} "
        fi
    done

    for wdev in $scan_devs; do
        out=$(iw dev "$wdev" scan 2>/dev/null || true)
        [ -z "$out" ] && out=$(iw dev "$wdev" scan dump 2>/dev/null || true)
        if [ -n "$out" ]; then
            raw="${raw}
${out}"
        elif command -v iwinfo >/dev/null 2>&1; then
            out=$(iwinfo "$wdev" scan 2>/dev/null || true)
            [ -n "$out" ] && printf '%s\n' "$out" | awk '
                /ESSID: "/ {
                    s=$0; sub(/^.*ESSID: "/, "", s); sub(/".*$/, "", s)
                    essid=s; ch=0; sig=-99
                }
                /Channel:/ {
                    c=$0; sub(/^.*Channel:[ \t]*/, "", c); ch=int(c)
                }
                /Signal:/ {
                    g=$0; sub(/^.*Signal:[ \t]*/, "", g); sig=int(g)
                    if (essid != "") {
                        f = (ch >= 36) ? 5180 : 2412
                        printf "%s\037%d\037%d\n", essid, f, sig
                        essid=""
                    }
                }
            '
        fi
    done

    [ -n "$raw" ] && printf '%s\n' "$raw" | awk '
        /^BSS / {
            if (ssid != "" && freq > 0) printf "%s\037%d\037%d\n", ssid, freq, sig
            ssid=""; freq=0; sig=-100
        }
        /freq:/ { freq = int($2) }
        /signal:/ { sig = int($2) }
        /SSID:/ {
            s = $0; sub(/^.*SSID: /, "", s)
            if (s != "" && s != "\\x00") ssid = s
        }
        END {
            if (ssid != "" && freq > 0) printf "%s\037%d\037%d\n", ssid, freq, sig
        }
    '
}

mark_last_connected() {
    local target_ssid="$1" now tmp_file old_umask
    [ -s "$CONF_FILE" ] || return 0
    now=$(date +%s 2>/dev/null || echo 0)
    case "$now" in ''|*[!0-9]*) now=0 ;; esac
    tmp_file="${CONF_FILE}.tmp.$$"
    old_umask=$(umask)
    umask 077
    if jq -c --arg s "$target_ssid" --argjson now "$now" '
        .profiles = (.profiles | map(if .ssid == $s then .last_connected = $now else . end))
    ' "$CONF_FILE" > "$tmp_file" 2>/dev/null && jq -e 'type == "object"' "$tmp_file" >/dev/null 2>&1; then
        chmod 600 "$tmp_file" 2>/dev/null || true
        mv -f "$tmp_file" "$CONF_FILE" 2>/dev/null || rm -f "$tmp_file" 2>/dev/null
    else
        rm -f "$tmp_file" 2>/dev/null || true
    fi
    umask "$old_umask"
}

switch_to_profile() {
    local prof_id="$1" hint_freq="${2:-0}" req_mode="${3:-}"
    [ -s "$CONF_FILE" ] || return 1

    if ! acquire_switch_lock; then
        log_msg "Switch already in progress, skipping id=$prof_id"
        return 1
    fi
    trap 'release_switch_lock' EXIT INT TERM

    local p_json ssid key enc band dev hidden ip_mode s_ip s_mask s_gw s_dns
    p_json=$(jq -c --arg id "$prof_id" '.profiles[] | select(.id == $id)' "$CONF_FILE" 2>/dev/null | head -n1)
    if [ -z "$p_json" ]; then
        release_switch_lock
        trap - EXIT INT TERM
        return 1
    fi

    ssid=$(printf '%s' "$p_json" | jq -r '.ssid // ""')
    key=$(printf '%s' "$p_json" | jq -r '.key // ""')
    enc=$(printf '%s' "$p_json" | jq -r '.encryption // "psk2"')
    band=$(printf '%s' "$p_json" | jq -r '.band // "auto"')
    dev=$(printf '%s' "$p_json" | jq -r '.device // "auto"')
    hidden=$(printf '%s' "$p_json" | jq -r 'if .hidden == true then "1" else "0" end')
    ip_mode=$(printf '%s' "$p_json" | jq -r 'if .ip_mode == "static" then "static" else "dhcp" end')
    s_ip=$(printf '%s' "$p_json" | jq -r '.static_ip // ""')
    s_mask=$(printf '%s' "$p_json" | jq -r '.static_netmask // "255.255.255.0"')
    s_gw=$(printf '%s' "$p_json" | jq -r '.static_gateway // ""')
    s_dns=$(printf '%s' "$p_json" | jq -r '.static_dns // ""')

    if [ -z "$ssid" ]; then
        release_switch_lock
        trap - EXIT INT TERM
        return 1
    fi

    resolve_radios
    local target_dev="$dev"
    if [ "$target_dev" = "auto" ] || [ -z "$target_dev" ] || ! uci -q get "wireless.${target_dev}" >/dev/null 2>&1; then
        if [ "$band" = "5GHz" ]; then
            target_dev="$R5G_DEV"
        elif [ "$band" = "2.4GHz" ]; then
            target_dev="$R2G_DEV"
        elif [ "${hint_freq:-0}" -ge 4900 ] 2>/dev/null; then
            target_dev="$R5G_DEV"
        else
            target_dev="$R2G_DEV"
        fi
    fi

    if [ -z "$target_dev" ] || ! uci -q get "wireless.${target_dev}" >/dev/null 2>&1; then
        log_msg "No matching wireless radio for hotspot='$ssid' band=$band dev=$dev"
        release_switch_lock
        trap - EXIT INT TERM
        return 1
    fi

    log_msg "Switching wwan to hotspot='$ssid' dev=$target_dev enc=$enc ip_mode=$ip_mode (freq=${hint_freq})"

    local mesh_role phy_name _rpath base_mac sta_mac ap_mac mapped_enc pmf_mode enc_lc bl_seen ap_sec own_bssid w_ap live_bssid pend_tok _rap _m_ap
    mesh_role=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
    if [ "$req_mode" = "repeater" ] || [ "$req_mode" = "wisp" ]; then
        if [ "$mesh_role" != "$req_mode" ]; then
            if [ "$mesh_role" = "router" ]; then
                local _bk_ip
                _bk_ip=$(uci -q get network.lan.ipaddr 2>/dev/null | awk '{print $1}' | cut -d/ -f1)
                if [ -n "$_bk_ip" ] && [ -z "$(uci -q get maxnet_mesh.backup.lan_ip 2>/dev/null)" ]; then
                    uci -q set maxnet_mesh.backup=backup
                    uci -q set "maxnet_mesh.backup.lan_ip=$_bk_ip"
                    uci -q set "maxnet_mesh.backup.netmask=$(uci -q get network.lan.netmask 2>/dev/null || echo 255.255.255.0)"
                fi
            fi
            uci -q set maxnet_mesh.local=settings
            uci -q set "maxnet_mesh.local.mode=$req_mode"
            uci -q commit maxnet_mesh
            mesh_role="$req_mode"
            if [ -r /usr/lib/maxnet/net_helpers.sh ]; then
                . /usr/lib/maxnet/net_helpers.sh 2>/dev/null || true
                type sync_flow_offload_for_mode >/dev/null 2>&1 && sync_flow_offload_for_mode "$req_mode" >/dev/null 2>&1 || true
            fi
        fi
    fi

    # Apply per-hotspot IP mode (default DHCP avoids subnet conflicts across different backup hotspots!)
    uci set network.wwan=interface
    uci set network.wwan.metric='20'
    uci set network.wwan.defaultroute='1'
    # Clear stale repeater_bridge on every hotspot switch (both static & dhcp)
    uci -q delete network.repeater_bridge
    if [ "$ip_mode" = "static" ] && [ -n "$s_ip" ] && [ -n "$s_gw" ]; then
        uci set network.wwan.proto='static'
        uci set network.wwan.ipaddr="$s_ip"
        uci set network.wwan.netmask="${s_mask:-255.255.255.0}"
        uci set network.wwan.gateway="$s_gw"
        uci -q delete network.wwan.dns
        if [ -n "$s_dns" ]; then
            for _d in $(printf '%s' "$s_dns" | tr ',' ' '); do
                [ -n "$_d" ] && uci -q add_list network.wwan.dns="$_d"
            done
        fi
    else
        uci set network.wwan.proto='dhcp'
        uci -q delete network.wwan.ipaddr
        uci -q delete network.wwan.netmask
        uci -q delete network.wwan.gateway
        uci -q delete network.wwan.dns
    fi
    if ! uci -q get network.wwan6 >/dev/null 2>&1; then
        uci set network.wwan6=interface
        uci set network.wwan6.device='@wwan'
        uci set network.wwan6.proto='dhcpv6'
        uci set network.wwan6.reqaddress='try'
        uci set network.wwan6.reqprefix='auto'
    fi
    uci commit network

    # Distinct local STA MAC & AP MAC (resolve phy dynamically; never fall back to hardcoded radio0/radio1 or phy0)
    phy_name=$(iwinfo nl80211 phyname "$target_dev" 2>/dev/null || true)
    if [ -z "$phy_name" ] && [ -r /etc/board.json ]; then
        _rpath=$(uci -q get "wireless.${target_dev}.path" 2>/dev/null || true)
        [ -n "$_rpath" ] && phy_name=$(jq -r --arg p "$_rpath" '.wlan // {} | to_entries[] | select(.value.path == $p) | .key' /etc/board.json 2>/dev/null | head -n 1)
    fi
    base_mac=""
    [ -n "$phy_name" ] && [ -r "/sys/class/ieee80211/${phy_name}/macaddress" ] && base_mac=$(cat "/sys/class/ieee80211/${phy_name}/macaddress" 2>/dev/null || true)
    if [ -n "$base_mac" ]; then
        sta_mac=$(derive_local_mac "$base_mac" 64 || true)
        if uci -q get "wireless.default_${target_dev}" >/dev/null 2>&1 && [ -z "$(uci -q get "wireless.default_${target_dev}.macaddr" 2>/dev/null || true)" ]; then
            ap_mac=$(derive_local_mac "$base_mac" 16 || true)
            [ -n "${ap_mac:-}" ] && uci set "wireless.default_${target_dev}.macaddr=$ap_mac"
        fi
    fi

    uci set wireless.wwan=wifi-iface
    uci set wireless.wwan.device="$target_dev"
    uci set wireless.wwan.network='wwan'
    uci set wireless.wwan.mode='sta'
    uci set wireless.wwan.ssid="$ssid"
    uci set wireless.wwan.scan_ssid="$hidden"
    uci set wireless.wwan.disabled='0'
    uci set wireless.wwan.ieee80211k='1'
    uci set wireless.wwan.uapsd='0'
    uci -q delete wireless.wwan.bssid
    uci -q delete wireless.wwan.bss_transition
    [ -n "${sta_mac:-}" ] && uci set wireless.wwan.macaddr="$sta_mac"
    uci -q delete wireless."$target_dev".disabled

    # Allow auto channel follow on hotspot switch so phone hotspot channel changes never block association
    uci set wireless."$target_dev".channel='auto'

    # Apply shared AP+STA tuning matching wifi_connect
    for _rap in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-iface$/\1/p'); do
        [ "$(uci -q get "wireless.${_rap}.mode" 2>/dev/null || echo ap)" = "sta" ] && continue
        uci -q set "wireless.${_rap}.disassoc_low_ack=0"
        uci -q set "wireless.${_rap}.multicast_to_unicast=0"
        uci -q set "wireless.${_rap}.isolate=0"
    done
    if [ "$(uci -q get "wireless.${target_dev}.band" 2>/dev/null || true)" = "5g" ]; then
        uci -q set "wireless.${target_dev}.he_mu_beamformer=0"
    fi

    # Blacklist own AP BSSID(s)
    uci -q delete wireless.wwan.bssid_blacklist
    bl_seen=" "
    for ap_sec in ${R2G_DEV:+"default_${R2G_DEV}"} ${R5G_DEV:+"default_${R5G_DEV}"}; do
        own_bssid=$(uci -q get "wireless.${ap_sec}.macaddr" 2>/dev/null | tr 'A-Z' 'a-z')
        [ -n "$own_bssid" ] || continue
        case "$bl_seen" in *" $own_bssid "*) continue ;; esac
        bl_seen="${bl_seen}${own_bssid} "
        uci add_list wireless.wwan.bssid_blacklist="$own_bssid"
    done
    for w_ap in $(iw dev 2>/dev/null | awk '/Interface/ {print $2}' | grep -E 'ap[0-9]+$'); do
        live_bssid=$(cat "/sys/class/net/${w_ap}/address" 2>/dev/null | tr 'A-Z' 'a-z')
        [ -n "$live_bssid" ] || continue
        case "$bl_seen" in *" $live_bssid "*) continue ;; esac
        bl_seen="${bl_seen}${live_bssid} "
        uci add_list wireless.wwan.bssid_blacklist="$live_bssid"
    done

    mapped_enc="none"
    pmf_mode="0"
    enc_lc=$(printf '%s' "$enc" | tr 'A-Z' 'a-z')
    if [ -n "$key" ] && [ "$enc_lc" != "none" ]; then
        case "$enc_lc" in
            *sae-mixed*|*wpa2/wpa3*|*mixed*sae*|*sae*mixed*)
                mapped_enc="sae-mixed"
                pmf_mode="1"
                ;;
            *sae*|*wpa3*|*psk3*)
                mapped_enc="sae"
                pmf_mode="2"
                ;;
            *mixed*|*wpa/*)
                mapped_enc="psk-mixed"
                pmf_mode="0"
                ;;
            *)
                mapped_enc="psk2"
                pmf_mode="0"
                ;;
        esac
        uci set wireless.wwan.encryption="$mapped_enc"
        uci set wireless.wwan.key="$key"
        uci set wireless.wwan.ieee80211w="$pmf_mode"
    else
        uci set wireless.wwan.encryption='none'
        uci set wireless.wwan.ieee80211w='0'
        uci -q delete wireless.wwan.key
    fi

    # Keep any local APs configured with ssid_source=repeater_mirror in sync with active hotspot profile
    for _m_ap in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-iface$/\1/p'); do
        [ "$(uci -q get "wireless.${_m_ap}.mode" 2>/dev/null || echo ap)" = "sta" ] && continue
        [ "$(uci -q get "wireless.${_m_ap}.ssid_source" 2>/dev/null || true)" = "repeater_mirror" ] || continue
        uci set "wireless.${_m_ap}.ssid=$ssid"
        uci set "wireless.${_m_ap}.encryption=$mapped_enc"
        uci set "wireless.${_m_ap}.ieee80211w=$pmf_mode"
        if [ "$mapped_enc" = "none" ]; then
            uci -q delete "wireless.${_m_ap}.key"
        else
            uci set "wireless.${_m_ap}.key=$key"
        fi
        if [ "$mapped_enc" = "none" ] || [ "$mapped_enc" = "sae" ]; then
            uci -q delete "wireless.${_m_ap}.ieee80211r"
            uci -q delete "wireless.${_m_ap}.ft_psk_generate_local"
            uci -q delete "wireless.${_m_ap}.ft_over_ds"
            uci -q delete "wireless.${_m_ap}.mobility_domain"
        fi
    done

    uci commit wireless

    pend_tok="$(date +%s 2>/dev/null || echo 1)_$$"
    printf '%s\n' "$pend_tok" > /tmp/maxnet_wifi_connect_pending 2>/dev/null || true
    rm -f /tmp/maxnet_manual_disconnect 2>/dev/null || true

    /etc/init.d/network reload >/dev/null 2>&1 || true
    /sbin/wifi reload >/dev/null 2>&1 || true

    # Poll up to 20s for association (sae-mixed WPA2/WPA3 transition often takes >10s)
    local _poll=0 _connected=0
    while [ "$_poll" -lt 10 ]; do
        sleep 2
        _poll=$((_poll + 1))
        if is_sta_connected; then
            _connected=1
            break
        fi
        [ "$_poll" -eq 5 ] && /sbin/ifup wwan >/dev/null 2>&1 || true
    done

    [ "$(cat /tmp/maxnet_wifi_connect_pending 2>/dev/null || true)" = "$pend_tok" ] && rm -f /tmp/maxnet_wifi_connect_pending 2>/dev/null || true
    release_switch_lock
    trap - EXIT INT TERM

    if [ "$_connected" -eq 1 ]; then
        log_msg "Connected successfully to '$ssid'"
        set_profile_fail_info "$prof_id" 0 0
        mark_last_connected "$ssid"
        return 0
    fi
    local _finfo _fcnt _fts _fnow
    _finfo=$(get_profile_fail_info "$prof_id")
    _fcnt="${_finfo%% *}"
    case "$_fcnt" in ''|*[!0-9]*) _fcnt=0 ;; esac
    _fcnt=$((_fcnt + 1))
    _fnow=$(date +%s 2>/dev/null || echo 0)
    set_profile_fail_info "$prof_id" "$_fcnt" "$_fnow"
    log_msg "Association pending/failed for '$ssid' (consecutive_fails=$_fcnt)"
    return 1
}

# One-shot manual connect mode
if [ "${1:-}" = "--connect" ] && [ -n "${2:-}" ]; then
    switch_to_profile "$2" "${3:-0}" "${4:-}"
    exit $?
fi

# Background failover daemon loop
MISS_COUNT=0
LAST_SWITCH_TS=0
LAST_TRIED_SSID=""
LAST_TRIED_TS=0
LAST_CONNECTED_SSID=""

log_msg "MaxNet hotspot failover daemon started"

while true; do
    OP_MODE=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
    case "$OP_MODE" in
        repeater|wisp) ;;
        *)
            MISS_COUNT=0
            sleep 60
            continue
            ;;
    esac

    if [ ! -s "$CONF_FILE" ]; then
        MISS_COUNT=0
        sleep 30
        continue
    fi

    AUTO_SW=$(jq -r 'if .auto_switch == false then "0" else "1" end' "$CONF_FILE" 2>/dev/null || echo "0")
    if [ "$AUTO_SW" != "1" ]; then
        MISS_COUNT=0
        sleep 30
        continue
    fi

    if [ -f /tmp/maxnet_manual_disconnect ] || [ -f /tmp/maxnet_wifi_connect_pending ]; then
        MISS_COUNT=0
        sleep 12
        continue
    fi

    if is_sta_connected; then
        MISS_COUNT=0
        CUR_SSID=$(uci -q get wireless.wwan.ssid 2>/dev/null || echo "")
        if [ -n "$CUR_SSID" ] && [ "$CUR_SSID" != "$LAST_CONNECTED_SSID" ]; then
            LAST_CONNECTED_SSID="$CUR_SSID"
            mark_last_connected "$CUR_SSID"
        fi
        sleep 12
        continue
    fi

    # STA disconnected
    LAST_CONNECTED_SSID=""
    MISS_COUNT=$((MISS_COUNT + 1))
    if [ "$MISS_COUNT" -lt "$MISS_THRESHOLD" ]; then
        sleep 12
        continue
    fi

    NOW=$(date +%s 2>/dev/null || echo 0)
    if [ $((NOW - LAST_SWITCH_TS)) -lt "$MIN_SWITCH_GAP" ]; then
        sleep 10
        continue
    fi

    ENABLED_COUNT=$(jq -r '[.profiles[]? | select(.enabled != false and (.ssid // "") != "")] | length' "$CONF_FILE" 2>/dev/null || echo 0)
    if [ "${ENABLED_COUNT:-0}" -eq 0 ] 2>/dev/null; then
        sleep 20
        continue
    fi

    SCAN_LIST=$(scan_visible_ssids)
    CHOSEN_ID=""
    CHOSEN_SSID=""
    CHOSEN_FREQ=0
    FALLBACK_ID=""
    FALLBACK_SSID=""
    FALLBACK_FREQ=0

    # Walk enabled saved profiles in priority order (US-delimited to allow | or tab in SSIDs)
    PROFILES_US=$(jq -r '
        (.profiles // []) | sort_by(.priority // 999) |
        .[] | select(.enabled != false and (.ssid // "") != "") |
        ((.id // "") + "\u001f" + (.ssid // "") + "\u001f" + (if .hidden == true then "1" else "0" end))
    ' "$CONF_FILE" 2>/dev/null || true)

    OLD_IFS="$IFS"
    IFS='
'
    for row in $PROFILES_US; do
        [ -n "$row" ] || continue
        pid=$(printf '%s' "$row" | awk -F'\037' '{print $1}')
        pssid=$(printf '%s' "$row" | awk -F'\037' '{print $2}')
        [ -n "$pid" ] && [ -n "$pssid" ] || continue

        # Respect exponential backoff on repeated auth/association failures (prevents wrong-pw reload loop)
        _pfinfo=$(get_profile_fail_info "$pid")
        _pfcnt="${_pfinfo%% *}"
        _pfts="${_pfinfo#* }"
        case "$_pfcnt" in ''|*[!0-9]*) _pfcnt=0 ;; esac
        case "$_pfts" in ''|*[!0-9]*) _pfts=0 ;; esac
        if [ "$_pfcnt" -gt 0 ]; then
            _bo=60
            [ "$_pfcnt" -eq 2 ] && _bo=180
            [ "$_pfcnt" -eq 3 ] && _bo=600
            [ "$_pfcnt" -ge 4 ] && _bo=1800
            [ $((NOW - _pfts)) -lt "$_bo" ] && continue
        fi

        # Check if visible in scan output (pick strongest freq if multiple BSSIDs)
        match_line=$(printf '%s\n' "$SCAN_LIST" | awk -F'\037' -v t="$pssid" '
            $1 == t {
                if (best_sig == "" || int($3) > int(best_sig)) {
                    best_sig = $3
                    best_freq = $2
                }
            }
            END { if (best_sig != "") printf "%s\037%s\n", best_freq, best_sig }
        ')
        if [ -n "$match_line" ]; then
            mfreq=$(printf '%s' "$match_line" | awk -F'\037' '{print $1}')
            if [ "$pssid" = "$LAST_TRIED_SSID" ] && [ $((NOW - LAST_TRIED_TS)) -lt "$RETRY_SAME_BACKOFF" ]; then
                [ -z "$FALLBACK_ID" ] && { FALLBACK_ID="$pid"; FALLBACK_SSID="$pssid"; FALLBACK_FREQ="$mfreq"; }
                continue
            fi
            CHOSEN_ID="$pid"
            CHOSEN_SSID="$pssid"
            CHOSEN_FREQ="$mfreq"
            break
        fi
    done
    IFS="$OLD_IFS"

    if [ -z "$CHOSEN_ID" ] && [ -n "$FALLBACK_ID" ]; then
        CHOSEN_ID="$FALLBACK_ID"
        CHOSEN_SSID="$FALLBACK_SSID"
        CHOSEN_FREQ="$FALLBACK_FREQ"
    fi

    if [ -n "$CHOSEN_ID" ]; then
        LAST_SWITCH_TS="$NOW"
        LAST_TRIED_SSID="$CHOSEN_SSID"
        LAST_TRIED_TS="$NOW"
        MISS_COUNT=0
        switch_to_profile "$CHOSEN_ID" "$CHOSEN_FREQ" || true
        sleep 12
    else
        sleep 15
    fi
done
