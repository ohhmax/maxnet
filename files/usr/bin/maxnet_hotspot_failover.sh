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
LOCK_STORE_FILE="/tmp/maxnet_wifi_hotspots.lock"
LOG_FILE="/tmp/maxnet_hotspot_failover.log"
LOCK_DIR="/tmp/maxnet_hotspot_switch.lock"
LOCK_PID_FILE="${LOCK_DIR}/pid"
FAIL_COUNTS_FILE="/tmp/maxnet_hotspot_fail_counts"
MAX_LOG_BYTES=16384
MISS_THRESHOLD=2
MIN_SWITCH_GAP=25
RETRY_SAME_BACKOFF=45
_US=$(printf '\037')
_PEND_TOK=""
_PEND_OWNED=0

[ -r /usr/lib/maxnet/wifi_reg_caps.sh ] && . /usr/lib/maxnet/wifi_reg_caps.sh 2>/dev/null || true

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

cleanup_switch_state() {
    if [ "${_PEND_OWNED:-0}" = "1" ] && [ -n "${_PEND_TOK:-}" ] && \
       [ "$(cat /tmp/maxnet_wifi_connect_pending 2>/dev/null || true)" = "$_PEND_TOK" ]; then
        rm -f /tmp/maxnet_wifi_connect_pending 2>/dev/null || true
    fi
    _PEND_OWNED=0
    release_switch_lock
}

find_ap_section_for_radio() {
    local rdev="$1" _s
    [ -n "$rdev" ] || return 1
    uci -q show wireless 2>/dev/null | sed -n "s/^wireless\.\([^.=]*\)\.device='${rdev}'$/\1/p" | while read -r _s; do
        if [ "$(uci -q get "wireless.${_s}.mode" 2>/dev/null || echo ap)" != "sta" ]; then
            printf '%s\n' "$_s"
            break
        fi
    done
}

clear_ft_options() {
    local sec="$1"
    [ -n "$sec" ] || return 0
    uci -q set "wireless.${sec}.ieee80211r=0"
    uci -q delete "wireless.${sec}.ft_psk_generate_local"
    uci -q delete "wireless.${sec}.mobility_domain"
    uci -q delete "wireless.${sec}.ft_over_ds"
    uci -q delete "wireless.${sec}.reassociation_deadline"
}

resolve_shared_5g_htmode() {
    local req_ht="$1" req_ch="${2:-auto}" req_cc="${3:-IN}" he160_on="${4:-0}"
    local pfx="HE" down caps_json supp160 ch_ok r_code r_msg
    case "$req_ht" in VHT*) pfx="VHT" ;; esac
    case "$req_ht" in
        HE160|VHT160)
            down="${pfx}80"
            if [ "$he160_on" != "1" ]; then
                type save_5g_fallback_state >/dev/null 2>&1 && \
                    save_5g_fallback_state "HE160_DISABLED" "Enable HE160 is OFF; shared AP+STA capped at ${down}." "$req_ht" "$down" "$req_cc" "$req_ch"
                printf '%s' "$down"
                return 0
            fi
            if type probe_5g_reg_caps >/dev/null 2>&1; then
                caps_json=$(probe_5g_reg_caps "$req_cc" "${req_ch:-auto}")
                supp160=$(printf '%s' "$caps_json" | jq -r '.supports_160' 2>/dev/null || echo "false")
                ch_ok=$(printf '%s' "$caps_json" | jq -r '.channel_160_ok' 2>/dev/null || echo "false")
                if [ "$supp160" = "true" ] && { [ -z "$req_ch" ] || [ "$req_ch" = "auto" ] || [ "$ch_ok" = "true" ]; }; then
                    if type apsta_160_dfs_unsafe >/dev/null 2>&1 && apsta_160_dfs_unsafe "$caps_json" "${req_ch:-auto}"; then
                        type save_5g_fallback_state >/dev/null 2>&1 && \
                            save_5g_fallback_state "APSTA_DFS_CAC_GUARD" "5 GHz shared AP+STA capped at ${down} to avoid DFS CAC disconnects on channel=${req_ch:-auto}." "$req_ht" "$down" "$req_cc" "$req_ch"
                        printf '%s' "$down"
                    else
                        type clear_5g_fallback_state >/dev/null 2>&1 && clear_5g_fallback_state
                        printf '%s' "$req_ht"
                    fi
                else
                    r_code=$(printf '%s' "$caps_json" | jq -r '.reason_code // "REG_NO_160_SUPPORT"' 2>/dev/null || echo "REG_NO_160_SUPPORT")
                    r_msg=$(printf '%s' "$caps_json" | jq -r '.reason_message // "Regulatory or channel rules disallow 160 MHz; shared AP+STA set to 80 MHz."' 2>/dev/null || true)
                    type save_5g_fallback_state >/dev/null 2>&1 && \
                        save_5g_fallback_state "$r_code" "$r_msg" "$req_ht" "$down" "$req_cc" "$req_ch"
                    printf '%s' "$down"
                fi
            else
                # Safe conservative fallback if wifi_reg_caps.sh unavailable on auto channel
                printf '%s' "$down"
            fi
            return 0
            ;;
        *)
            printf '%s' "$req_ht"
            return 0
            ;;
    esac
}

get_profile_fail_info() {
    local pid="$1"
    [ -r "$FAIL_COUNTS_FILE" ] || { printf '0 0'; return 0; }
    _ID="$pid" awk -F'\037' '$1 == ENVIRON["_ID"] { printf "%d %d", $2+0, $3+0; found=1; exit } END { if (!found) printf "0 0" }' "$FAIL_COUNTS_FILE" 2>/dev/null
}

set_profile_fail_info() {
    local pid="$1" cnt="$2" ts="$3"
    [ -n "$pid" ] || return 0
    touch "$FAIL_COUNTS_FILE" 2>/dev/null || true
    _ID="$pid" _C="$cnt" _T="$ts" awk -F'\037' -v OFS='\037' '
        $1 == ENVIRON["_ID"] { next }
        NF >= 3 { print }
        END { if (ENVIRON["_C"] + 0 > 0) print ENVIRON["_ID"], ENVIRON["_C"], ENVIRON["_T"] }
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
    local _r _b _rp
    for _r in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device$/\1/p'); do
        _b=$(uci -q get "wireless.${_r}.band" 2>/dev/null || echo "")
        [ "$_b" = "2g" ] && [ -z "$R2G_DEV" ] && R2G_DEV="$_r"
        [ "$_b" = "5g" ] && [ -z "$R5G_DEV" ] && R5G_DEV="$_r"
    done
    if [ -r /etc/board.json ] && { [ -z "$R2G_DEV" ] || [ -z "$R5G_DEV" ]; }; then
        for _r in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device$/\1/p'); do
            _rp=$(uci -q get "wireless.${_r}.path" 2>/dev/null || true)
            [ -n "$_rp" ] || continue
            if [ -z "$R5G_DEV" ] && [ "$_r" != "$R2G_DEV" ] && \
               jq -e --arg p "$_rp" '.wlan // {} | to_entries[] | select(.value.path == $p and .value.info.bands["5G"] != null)' /etc/board.json >/dev/null 2>&1; then
                R5G_DEV="$_r"
            elif [ -z "$R2G_DEV" ] && [ "$_r" != "$R5G_DEV" ] && \
                 jq -e --arg p "$_rp" '.wlan // {} | to_entries[] | select(.value.path == $p and .value.info.bands["2G"] != null)' /etc/board.json >/dev/null 2>&1; then
                R2G_DEV="$_r"
            fi
        done
    fi
    [ -n "$R2G_DEV" ] && [ "$R2G_DEV" = "$R5G_DEV" ] && R2G_DEV=""
}

is_sta_connected() {
    local target_ssid wstat wup wip sta_if="" link_out="" link_ssid=""
    if [ "$(uci -q get wireless.wwan.disabled 2>/dev/null || echo 0)" = "1" ]; then
        return 1
    fi
    target_ssid=$(uci -q get wireless.wwan.ssid 2>/dev/null || true)
    [ -n "$target_ssid" ] || return 1

    if command -v iw >/dev/null 2>&1; then
        sta_if=$(iw dev 2>/dev/null | awk '
            /^[ \t]*Interface / { iface=$2 }
            /type managed/ { print iface; exit }
        ')
        [ -n "$sta_if" ] || return 1
        link_out=$(iw dev "$sta_if" link 2>/dev/null || true)
        case "$link_out" in
            "Connected to "*) ;;
            *) return 1 ;;
        esac
        link_ssid=$(printf '%s\n' "$link_out" | sed -n 's/^[ \t]*SSID: //p' | head -n1)
        [ "$link_ssid" = "$target_ssid" ] || return 1
    fi

    if command -v ubus >/dev/null 2>&1; then
        wstat=$(ubus -t 2 call network.interface.wwan status 2>/dev/null || true)
        wup=$(printf '%s' "$wstat" | jq -r '.up // false' 2>/dev/null || echo "false")
        wip=$(printf '%s' "$wstat" | jq -r '.["ipv4-address"][0].address // empty' 2>/dev/null || true)
        [ "$wup" = "true" ] && [ -n "$wip" ] && [ "$wip" != "null" ] && return 0
        return 1
    fi

    if [ -n "$sta_if" ]; then
        ip -4 addr show dev "$sta_if" scope global 2>/dev/null | grep -q 'inet ' && return 0
    fi
    return 1
}

get_scan_devs() {
    local seen_phys=" " scan_devs="" phy_dir phy chosen dev
    command -v iw >/dev/null 2>&1 || return 0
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
            scan_devs="${scan_devs}${scan_devs:+ }${chosen}"
            seen_phys="${seen_phys}${phy} "
        fi
    done
    printf '%s' "$scan_devs"
}

scan_hidden_ssid() {
    local target="$1" wdev out=""
    [ -n "$target" ] && command -v iw >/dev/null 2>&1 || return 0
    for wdev in $(get_scan_devs); do
        out=$(iw dev "$wdev" scan ssid "$target" 2>/dev/null || true)
        [ -n "$out" ] || continue
        printf '%s\n' "$out" | _T="$target" awk '
            /^BSS / {
                if (matched && freq > 0 && (best_sig == "" || int(sig) > int(best_sig))) {
                    best_sig = sig; best_freq = freq
                }
                matched=0; freq=0; sig=-100
            }
            /freq:/ { freq = int($2) }
            /signal:/ { sig = int($2) }
            /SSID:/ {
                s = $0; sub(/^.*SSID: /, "", s)
                if (s == ENVIRON["_T"]) matched = 1
            }
            END {
                if (matched && freq > 0 && (best_sig == "" || int(sig) > int(best_sig))) {
                    best_sig = sig; best_freq = freq
                }
                if (best_sig != "") printf "%d\037%d\n", best_freq, best_sig
            }
        '
    done | awk -F'\037' '
        NF >= 2 {
            if (best_sig == "" || int($2) > int(best_sig)) {
                best_freq = $1; best_sig = $2
            }
        }
        END { if (best_sig != "") printf "%s\037%s\n", best_freq, best_sig }
    '
}

scan_visible_ssids() {
    # Outputs lines: <ssid>\037<freq_mhz>\037<signal_dbm>
    local scan_devs wdev raw="" out=""
    command -v iw >/dev/null 2>&1 || return 0
    scan_devs=$(get_scan_devs)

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
    local target_ssid="$1" now tmp_file old_umask _li=0
    [ -s "$CONF_FILE" ] || return 0
    now=$(date +%s 2>/dev/null || echo 0)
    case "$now" in ''|*[!0-9]*) now=0 ;; esac
    (
        while ! flock -n 7 2>/dev/null; do
            _li=$((_li + 1))
            [ "$_li" -ge 10 ] && exit 0
            sleep 1
        done
        [ -s "$CONF_FILE" ] || exit 0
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
    ) 7>"$LOCK_STORE_FILE"
}

switch_to_profile() {
    local prof_id="$1" hint_freq="${2:-0}" req_mode="${3:-}"
    [ -s "$CONF_FILE" ] || return 1

    if ! acquire_switch_lock; then
        log_msg "Switch already in progress, skipping id=$prof_id"
        return 1
    fi
    _PEND_TOK=""
    _PEND_OWNED=0
    trap 'cleanup_switch_state' EXIT INT TERM

    local p_json ssid key enc band dev hidden ip_mode s_ip s_mask s_gw s_dns
    p_json=$(jq -c --arg id "$prof_id" '.profiles[] | select(.id == $id)' "$CONF_FILE" 2>/dev/null | head -n1)
    if [ -z "$p_json" ]; then
        cleanup_switch_state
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
        cleanup_switch_state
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
        cleanup_switch_state
        trap - EXIT INT TERM
        return 1
    fi

    log_msg "Switching wwan to hotspot='$ssid' dev=$target_dev enc=$enc ip_mode=$ip_mode (freq=${hint_freq})"

    local _now_ts mesh_role phy_name _rpath base_mac sta_mac ap_mac ap_sec_tgt mapped_enc pmf_mode enc_lc bl_seen ap_sec own_bssid w_ap live_bssid _rap _m_ap _cur_ht _cur_cc _cur_he160 _new_ht _mirror_changed
    _now_ts=$(date +%s 2>/dev/null || echo 1)
    _PEND_TOK="${_now_ts}_$$"
    printf '%s\n' "$_now_ts" > /tmp/maxnet_wifi_connect_ts 2>/dev/null || true
    printf '%s\n' "$_PEND_TOK" > /tmp/maxnet_wifi_connect_pending 2>/dev/null || true
    _PEND_OWNED=1
    rm -f /tmp/maxnet_manual_disconnect 2>/dev/null || true

    mesh_role=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
    if [ "$req_mode" = "repeater" ] || [ "$req_mode" = "wisp" ]; then
        if [ "$mesh_role" != "$req_mode" ]; then
            if [ -x /usr/lib/maxnet/operation_mode.sh ]; then
                log_msg "Delegating mode switch ${mesh_role} -> ${req_mode} to operation_mode.sh"
                /usr/lib/maxnet/operation_mode.sh "$req_mode" >/dev/null 2>&1 || true
                mesh_role=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "$req_mode")
            else
                uci -q set maxnet_mesh.local=settings
                uci -q set "maxnet_mesh.local.mode=$req_mode"
                uci -q commit maxnet_mesh
                mesh_role="$req_mode"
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
        else
            uci -q add_list network.wwan.dns="$s_gw"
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
        uci set network.wwan6.iface_464xlat='0'
    else
        uci set network.wwan6.iface_464xlat='0'
    fi
    uci commit network

    # Distinct local STA MAC & AP MAC (resolve phy & AP section dynamically)
    phy_name=$(iwinfo nl80211 phyname "$target_dev" 2>/dev/null || true)
    if [ -z "$phy_name" ] && [ -r /etc/board.json ]; then
        _rpath=$(uci -q get "wireless.${target_dev}.path" 2>/dev/null || true)
        [ -n "$_rpath" ] && phy_name=$(jq -r --arg p "$_rpath" '.wlan // {} | to_entries[] | select(.value.path == $p) | .key' /etc/board.json 2>/dev/null | head -n 1)
    fi
    base_mac=""
    [ -n "$phy_name" ] && [ -r "/sys/class/ieee80211/${phy_name}/macaddress" ] && base_mac=$(cat "/sys/class/ieee80211/${phy_name}/macaddress" 2>/dev/null || true)
    if [ -n "$base_mac" ]; then
        sta_mac=$(derive_local_mac "$base_mac" 64 || true)
        ap_sec_tgt=$(find_ap_section_for_radio "$target_dev")
        if [ -n "$ap_sec_tgt" ] && uci -q get "wireless.${ap_sec_tgt}" >/dev/null 2>&1 && [ -z "$(uci -q get "wireless.${ap_sec_tgt}.macaddr" 2>/dev/null || true)" ]; then
            ap_mac=$(derive_local_mac "$base_mac" 16 || true)
            [ -n "${ap_mac:-}" ] && uci set "wireless.${ap_sec_tgt}.macaddr=$ap_mac"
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

    # Apply shared AP+STA tuning matching wifi_connect (and clamp 160 MHz DFS on channel=auto)
    for _rap in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-iface$/\1/p'); do
        [ "$(uci -q get "wireless.${_rap}.mode" 2>/dev/null || echo ap)" = "sta" ] && continue
        uci -q set "wireless.${_rap}.disassoc_low_ack=0"
        uci -q set "wireless.${_rap}.multicast_to_unicast=0"
        uci -q set "wireless.${_rap}.isolate=0"
    done
    if [ "$(uci -q get "wireless.${target_dev}.band" 2>/dev/null || true)" = "5g" ] || [ "$target_dev" = "$R5G_DEV" ]; then
        uci -q set "wireless.${target_dev}.he_mu_beamformer=0"
        _cur_ht=$(uci -q get "wireless.${target_dev}.htmode" 2>/dev/null || echo "HE80")
        _cur_cc=$(uci -q get "wireless.${target_dev}.country" 2>/dev/null || echo "IN")
        { [ -z "$_cur_cc" ] || [ "$_cur_cc" = "00" ]; } && _cur_cc="IN"
        _cur_he160=$(uci -q get "wireless.${target_dev}.he160_enabled" 2>/dev/null || true)
        if [ -z "$_cur_he160" ]; then
            case "$_cur_ht" in HE160|VHT160) _cur_he160="1" ;; *) _cur_he160="0" ;; esac
        fi
        _new_ht=$(resolve_shared_5g_htmode "$_cur_ht" "auto" "$_cur_cc" "$_cur_he160")
        [ -n "$_new_ht" ] && [ "$_new_ht" != "$_cur_ht" ] && uci set "wireless.${target_dev}.htmode=$_new_ht"
    fi

    # Blacklist own AP BSSID(s) using dynamic UCI non-sta sections and live `iw dev` AP interfaces
    uci -q delete wireless.wwan.bssid_blacklist
    bl_seen=" "
    for ap_sec in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-iface$/\1/p'); do
        [ "$(uci -q get "wireless.${ap_sec}.mode" 2>/dev/null || echo ap)" = "sta" ] && continue
        own_bssid=$(uci -q get "wireless.${ap_sec}.macaddr" 2>/dev/null | tr 'A-Z' 'a-z')
        [ -n "$own_bssid" ] || continue
        case "$bl_seen" in *" $own_bssid "*) continue ;; esac
        bl_seen="${bl_seen}${own_bssid} "
        uci add_list wireless.wwan.bssid_blacklist="$own_bssid"
    done
    for w_ap in $(iw dev 2>/dev/null | awk '/^[ \t]*Interface /{i=$2} /^[ \t]*type AP$/{if(i!="") print i}'); do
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
            *sae-mixed*|*wpa2/wpa3*|*mixed*sae*|*sae*mixed*|*psk/sae*|*sae/psk*|*psk*sae*|*sae*psk*)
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

    uci commit wireless

    /etc/init.d/network reload >/dev/null 2>&1 || true
    /sbin/wifi reload >/dev/null 2>&1 || true

    # Poll up to 30s for association + SSID match + IPv4 lease
    local _poll=0 _connected=0
    while [ "$_poll" -lt 15 ]; do
        sleep 2
        _poll=$((_poll + 1))
        if is_sta_connected; then
            _connected=1
            break
        fi
        [ "$_poll" -eq 6 ] && /sbin/ifup wwan >/dev/null 2>&1 || true
    done

    if [ "$_connected" -eq 1 ]; then
        # Mirror repeater_mirror AP SSID/key ONLY after upstream association + IPv4 succeed
        _mirror_changed=0
        for _m_ap in $(uci -q show wireless 2>/dev/null | sed -n 's/^wireless\.\([^.=]*\)=wifi-iface$/\1/p'); do
            [ "$(uci -q get "wireless.${_m_ap}.mode" 2>/dev/null || echo ap)" = "sta" ] && continue
            [ "$(uci -q get "wireless.${_m_ap}.ssid_source" 2>/dev/null || true)" = "repeater_mirror" ] || continue
            if [ "$(uci -q get "wireless.${_m_ap}.ssid" 2>/dev/null || true)" != "$ssid" ] || \
               [ "$(uci -q get "wireless.${_m_ap}.encryption" 2>/dev/null || true)" != "$mapped_enc" ] || \
               [ "$(uci -q get "wireless.${_m_ap}.ieee80211w" 2>/dev/null || true)" != "$pmf_mode" ] || \
               [ "$(uci -q get "wireless.${_m_ap}.key" 2>/dev/null || true)" != "$([ "$mapped_enc" = "none" ] && printf '' || printf '%s' "$key")" ]; then
                uci set "wireless.${_m_ap}.ssid=$ssid"
                uci set "wireless.${_m_ap}.encryption=$mapped_enc"
                uci set "wireless.${_m_ap}.ieee80211w=$pmf_mode"
                if [ "$mapped_enc" = "none" ]; then
                    uci -q delete "wireless.${_m_ap}.key"
                    clear_ft_options "$_m_ap"
                else
                    uci set "wireless.${_m_ap}.key=$key"
                    [ "$mapped_enc" = "sae" ] && clear_ft_options "$_m_ap"
                fi
                _mirror_changed=1
            fi
        done
        if [ "$_mirror_changed" -eq 1 ]; then
            uci commit wireless
            /sbin/wifi reload >/dev/null 2>&1 || true
        fi
        cleanup_switch_state
        trap - EXIT INT TERM
        log_msg "Connected successfully to '$ssid'"
        set_profile_fail_info "$prof_id" 0 0
        mark_last_connected "$ssid"
        return 0
    fi

    cleanup_switch_state
    trap - EXIT INT TERM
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
    _had_noglob=0
    case "$-" in *f*) _had_noglob=1 ;; esac
    set -f
    IFS='
'
    for row in $PROFILES_US; do
        [ -n "$row" ] || continue
        pid=$(printf '%s' "$row" | awk -F'\037' '{print $1}')
        pssid=$(printf '%s' "$row" | awk -F'\037' '{print $2}')
        phidden=$(printf '%s' "$row" | awk -F'\037' '{print $3}')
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
        match_line=$(printf '%s\n' "$SCAN_LIST" | _T="$pssid" awk -F'\037' '
            $1 == ENVIRON["_T"] {
                if (best_sig == "" || int($3) > int(best_sig)) {
                    best_sig = $3
                    best_freq = $2
                }
            }
            END { if (best_sig != "") printf "%s\037%s\n", best_freq, best_sig }
        ')
        if [ -z "$match_line" ] && [ "$phidden" = "1" ]; then
            match_line=$(scan_hidden_ssid "$pssid")
        fi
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
    [ "$_had_noglob" -eq 0 ] && set +f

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
