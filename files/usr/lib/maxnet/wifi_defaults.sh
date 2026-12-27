#!/bin/sh
# ==============================================================================
# MAXNET Router OS — wifi_defaults
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Shared MAXNET Wi-Fi radio and default SSID initializer.
[ -r /usr/lib/maxnet/net_helpers.sh ] && . /usr/lib/maxnet/net_helpers.sh 2>/dev/null || true

# Canonical uppercase 4-hex MAC4 suffix from permanent base MAC (rejects 00:00:..., FF:FF:..., multicast, LA bit).
get_maxnet_default_mac4() {
    local m4=""
    if type get_maxnet_mac4 >/dev/null 2>&1; then
        m4=$(get_maxnet_mac4 2>/dev/null | tr 'a-f' 'A-F' || true)
    fi
    [ -n "$m4" ] && printf '%s' "$m4"
}

# Build consensus mode-aware default SSID (no Q/M/X on RF beacons, <= 17B):
#   router    -> MAXNET-3D9F     (5G: MAXNET-3D9F_5G)
#   mesh_node -> MAXNET-MS-3D9F  (5G: MAXNET-MS-3D9F_5G)
#   ap        -> MAXNET-AP-3D9F  (5G: MAXNET-AP-3D9F_5G)
#   repeater  -> MAXNET-RP-3D9F  (5G: MAXNET-RP-3D9F_5G)
#   bridge    -> MAXNET-BR-3D9F  (5G: MAXNET-BR-3D9F_5G)
#   wisp      -> MAXNET-WS-3D9F  (5G: MAXNET-WS-3D9F_5G)
get_maxnet_mode_ssid() {
    local band="${1:-2g}" mode="${2:-router}" mac4="${3:-}" tag="" base=""
    [ -n "$mac4" ] || mac4=$(get_maxnet_default_mac4 2>/dev/null || true)
    case "$mode" in
        router)    tag="" ;;
        mesh_node|mesh) tag="MS" ;;
        ap)        tag="AP" ;;
        repeater)  tag="RP" ;;
        bridge)    tag="BR" ;;
        wisp)      tag="WS" ;;
        *)         tag="" ;;
    esac
    if [ -n "$tag" ] && [ -n "$mac4" ]; then
        base="MAXNET-${tag}-${mac4}"
    elif [ -n "$tag" ]; then
        base="MAXNET-${tag}"
    elif [ -n "$mac4" ]; then
        base="MAXNET-${mac4}"
    else
        base="MAXNET"
    fi
    if [ "$band" = "5g" ]; then
        printf '%s_5G' "$base"
    else
        printf '%s' "$base"
    fi
}

# True when current SSID is still an uncustomized factory/legacy/mode preset string.
is_maxnet_default_ssid() {
    local s="${1:-}"
    case "$s" in
        ""|OpenWrt|MAXNET|MAXNET-5G|MAXNET_5G|MAXNET-Mesh|MAXNET-Mesh-5G|MAXNET-AP|MAXNET-AP-5G|MAXNET-Ext|MAXNET-Ext-5G|MAXNET-Bridge|MAXNET-Bridge-5G|MAXNET-WISP|MAXNET-WISP-5G)
            return 0 ;;
        MAXNET-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]|MAXNET-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-5G|MAXNET-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]_5G)
            return 0 ;;
        MAXNET-MS-*|MAXNET-AP-*|MAXNET-RP-*|MAXNET-BR-*|MAXNET-WS-*)
            return 0 ;;
    esac
    return 1
}

# UTF-8 byte-safe truncation helper for <Parent>_EXT (never splits multibyte codepoints).
format_repeater_ext_ssid() {
    local parent="$1" band="${2:-2g}" mac4="${3:-}" suffix="_EXT" max_pfx=28 cleaned="" out=""
    [ "$band" = "5g" ] && { suffix="_EXT_5G"; max_pfx=25; }
    # Strip trailing _EXT / _EXT_5G to avoid _EXT_EXT chaining, and trim trailing whitespace only on prefix
    cleaned=$(printf '%s' "$parent" | sed -E 's/(_EXT_5G|_EXT)+$//; s/[[:space:]]+$//; s/_+$//')
    if [ -z "$cleaned" ]; then
        get_maxnet_mode_ssid "$band" "repeater" "$mac4"
        return 0
    fi
    # Truncate cleanly on UTF-8 codepoint boundary using LC_ALL=C byte-oriented awk
    out=$(printf '%s' "$cleaned" | LC_ALL=C awk -v maxb="$max_pfx" '{
        s = $0; n = length(s); out = ""; b = 0; i = 1
        while (i <= n) {
            c = substr(s, i, 1)
            if (c < "\200") cl = 1
            else if (c >= "\360") cl = 4
            else if (c >= "\340") cl = 3
            else if (c >= "\300") cl = 2
            else { i++; continue }
            if (i + cl - 1 > n) break
            if (b + cl > maxb) break
            out = out substr(s, i, cl)
            b += cl
            i += cl
        }
        gsub(/[[:space:]_]+$/, "", out)
        printf "%s", out
    }')
    if [ -z "$out" ]; then
        get_maxnet_mode_ssid "$band" "repeater" "$mac4"
    else
        printf '%s%s' "$out" "$suffix"
    fi
}

# Pick a regulatory-valid, non-DFS primary channel with minimum cached interference across ANY router/region.
pick_clean_non_dfs_channel() {
    local phy_name="$1" band="$2" cands="11 6 1" def_ch="11" scan_if="" dump=""
    if [ "$band" = "5g" ]; then
        cands="36 40 44 48 149 153 157 161"
        def_ch="36"
    fi
    if [ -n "$phy_name" ] && command -v iw >/dev/null 2>&1; then
        scan_if=$(iw dev 2>/dev/null | awk -v p="$phy_name" '
            $1 == "phy#" { cur = "phy" substr($0, index($0,"#")+1) }
            cur == p && $1 == "Interface" { print $2; exit }
        ')
        [ -n "$scan_if" ] && dump=$(iw dev "$scan_if" scan dump 2>/dev/null || true)
        local ch_info chosen
        ch_info=$(iw phy "$phy_name" channels 2>/dev/null || true)
        chosen=$(printf '%s\n' "$ch_info" | awk -v cands="$cands" -v dump_str="$dump" -v band="$band" '
            BEGIN {
                nc = split(cands, clist, " ")
                for (i = 1; i <= nc; i++) want[clist[i]] = i
                if (dump_str != "") {
                    nd = split(dump_str, dlines, "\n")
                    for (j = 1; j <= nd; j++) {
                        if (dlines[j] ~ /^\t*\*? ?primary channel: [0-9]+/) {
                            ch = dlines[j]; sub(/.*primary channel: /, "", ch); sub(/[^0-9].*/, "", ch)
                            if (band == "5g") {
                                b = (ch >= 36 && ch <= 48) ? "b36" : ((ch >= 149 && ch <= 165) ? "b149" : ch)
                                busy[b]++
                            } else {
                                busy[ch]++
                            }
                        }
                    }
                }
                cur_ch = 0; cur_ok = 0; cur_pwr = 0
            }
            /\* [0-9]+(\.[0-9]+)? MHz \[[0-9]+\]/ {
                if (cur_ch in want && cur_ok) {
                    b = (band == "5g") ? ((cur_ch >= 36 && cur_ch <= 48) ? "b36" : "b149") : cur_ch
                    cnt = busy[b] + 0
                    score = (cnt * 1000) - (cur_pwr * 10) + want[cur_ch]
                    if (best_ch == "" || score < best_score) {
                        best_score = score; best_ch = cur_ch; best_pwr = cur_pwr
                    }
                }
                cur_ch = $0; sub(/.*\[/, "", cur_ch); sub(/\].*/, "", cur_ch)
                cur_ok = ($0 !~ /[Dd]isabled/)
                cur_pwr = 0
                next
            }
            cur_ch in want {
                low = tolower($0)
                if (low ~ /no ir|radar detection|disabled/) cur_ok = 0
                if (low ~ /maximum tx power:[[:space:]]*[0-9]+/) {
                    pstr = low; sub(/.*maximum tx power:[[:space:]]*/, "", pstr); sub(/[^0-9.].*/, "", pstr)
                    cur_pwr = pstr + 0
                } else if (match(low, /\([0-9]+(\.[0-9]+)? dbm\)/)) {
                    ps = substr(low, RSTART + 1, RLENGTH - 6); cur_pwr = ps + 0
                }
            }
            END {
                if (cur_ch in want && cur_ok) {
                    b = (band == "5g") ? ((cur_ch >= 36 && cur_ch <= 48) ? "b36" : "b149") : cur_ch
                    cnt = busy[b] + 0
                    score = (cnt * 1000) - (cur_pwr * 10) + want[cur_ch]
                    if (best_ch == "" || score < best_score) best_ch = cur_ch
                }
                if (best_ch != "") print best_ch
            }
        ')
        [ -n "$chosen" ] && { printf '%s' "$chosen"; return 0; }
    fi
    printf '%s' "$def_ch"
}

_wd_hostapd_supports_opt() {
    if type hostapd_supports_opt >/dev/null 2>&1; then
        hostapd_supports_opt "$1"
        return $?
    fi
    local opt="$1" bin=""
    [ -e /usr/sbin/wpad ] && bin=/usr/sbin/wpad
    [ -z "$bin" ] && [ -e /usr/sbin/hostapd ] && bin=/usr/sbin/hostapd
    [ -n "$bin" ] && tr '\0' '\n' < "$bin" 2>/dev/null | grep -Fxq "$opt"
}

_wd_reg_txpower() {
    local cc="$1" freq="$2" db_path="/lib/firmware/regulatory.db" insp="/usr/lib/maxnet/regdb_inspect.uc" eirp=""
    if [ -r "$insp" ] && [ -r "$db_path" ] && command -v ucode >/dev/null 2>&1 && command -v jq >/dev/null 2>&1; then
        eirp=$(ucode "$insp" "$cc" "$db_path" 2>/dev/null | jq -r --argjson f "$freq" '
            [.rules[]? | select(.start_mhz <= ($f - 10) and .end_mhz >= ($f + 10) and (.no_ir | not) and (.max_eirp_dbm // 0) > 0) | .max_eirp_dbm] | if length > 0 then min else 0 end
        ' 2>/dev/null || echo 0)
        case "$eirp" in ''|*[!0-9]*) eirp=0 ;; esac
        if [ "$eirp" -gt 0 ]; then
            printf '%s' "$eirp"
            return 0
        fi
    fi
    case "$cc" in
        IN|US) printf '30' ;;
        *) printf '' ;;
    esac
}

apply_maxnet_wifi_defaults() {
    local do_reload="$1"
    local lock_dir="/tmp/.maxnet_wifi_defaults.lock"
    local wait_i=0 lock_pid=""
    while ! mkdir "$lock_dir" 2>/dev/null; do
        lock_pid=$(cat "$lock_dir/pid" 2>/dev/null || true)
        if [ -n "$lock_pid" ] && ! [ -d "/proc/$lock_pid" ]; then
            rm -rf "$lock_dir" 2>/dev/null || true
            continue
        fi
        wait_i=$((wait_i + 1))
        [ "$wait_i" -ge 30 ] && return 0
        sleep 1
    done
    echo "$$" > "$lock_dir/pid" 2>/dev/null || true

    [ -s /etc/config/wireless ] || /sbin/wifi config 2>/dev/null || true
    if [ ! -s /etc/config/wireless ]; then
        rm -rf "$lock_dir" 2>/dev/null || true
        return 0
    fi

    local changed=0 radio band iface cur_ssid cur_cc eff_cc cur_ht cur_he160 cur_base rpath phy_name cur_mode mac4 def_bss_color
    cur_mode=$(uci -q get maxnet_mesh.local.mode || echo "router")
    mac4=$(get_maxnet_default_mac4 || true)
    if [ -z "$mac4" ] && [ -r /sys/class/net/br-lan/address ]; then
        mac4=$(tr -d ':\r\n' < /sys/class/net/br-lan/address 2>/dev/null | tail -c 4 | tr 'a-f' 'A-F' || true)
    fi
    def_bss_color=42
    if [ -n "$mac4" ]; then
        case "$mac4" in
            *[!0-9A-Fa-f]*) ;;
            *) def_bss_color=$(( (0x${mac4} % 62) + 1 )) ;;
        esac
    fi

    for radio in $(uci -q show wireless | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device$/\1/p'); do
        band=$(uci -q get "wireless.${radio}.band")
        iface="default_${radio}"
        uci -q get "wireless.${iface}" >/dev/null 2>&1 || continue

        cur_ssid=$(uci -q get "wireless.${iface}.ssid")
        cur_cc=$(uci -q get "wireless.${radio}.country")

        if [ -z "$cur_cc" ] || [ "$cur_cc" = "00" ]; then
            uci set "wireless.${radio}.country=IN" 2>/dev/null || true
            changed=1
        fi
        if [ "$(uci -q get "wireless.${radio}.noscan")" != "1" ]; then
            uci set "wireless.${radio}.noscan=1" 2>/dev/null || true
            changed=1
        fi
        # Disable legacy 802.11b CCK rates (1-11 Mbps) by default to keep airtime clean for modern clients.
        if [ "$(uci -q get "wireless.${radio}.legacy_rates")" != "0" ]; then
            uci set "wireless.${radio}.legacy_rates=0" 2>/dev/null || true
            changed=1
        fi
        # Keep multicast_to_unicast=0 so OpenWrt does not enable ap_isolate=1 or rewrite ff:ff:ff:ff:ff:ff
        # broadcasts to STA unicast MACs, which drops relayd downstream DHCPv4 replies.
        if [ "$(uci -q get "wireless.${iface}.multicast_to_unicast")" != "0" ]; then
            uci set "wireless.${iface}.multicast_to_unicast=0" 2>/dev/null || true
            changed=1
        fi
        if [ -z "$(uci -q get "wireless.${iface}.isolate")" ]; then
            uci set "wireless.${iface}.isolate=0" 2>/dev/null || true
            changed=1
        fi
        # Avoid kicking sleeping/idle phones during brief PS missed ACKs (breaks VNC/SSH/calls)
        if [ "$(uci -q get "wireless.${iface}.disassoc_low_ack")" != "0" ]; then
            uci set "wireless.${iface}.disassoc_low_ack=0" 2>/dev/null || true
            changed=1
        fi

        if [ "$band" = "2g" ]; then
            local cur_ht2 cur_ch2 cur_p2 phy2
            cur_ht2=$(uci -q get "wireless.${radio}.htmode")
            cur_ch2=$(uci -q get "wireless.${radio}.channel")
            cur_p2=$(uci -q get "wireless.${radio}.path" 2>/dev/null || true)
            phy2=""
            [ -n "$cur_p2" ] && [ -r /etc/board.json ] && phy2=$(jq -r --arg p "$cur_p2" '.wlan // {} | to_entries[] | select(.value.path == $p) | .key' /etc/board.json 2>/dev/null | head -n 1)
            [ -n "$phy2" ] || { [ -r /etc/board.json ] && phy2=$(jq -r '.wlan // {} | to_entries[] | select(.value.info.bands["2G"] != null) | .key' /etc/board.json 2>/dev/null | head -n 1); }
            if [ -z "$phy2" ] && command -v iw >/dev/null 2>&1; then
                for wpath in /sys/class/ieee80211/phy*; do
                    [ -d "$wpath" ] || continue
                    if iw phy "$(basename "$wpath")" info 2>/dev/null | grep -qE "2412(\.0)? MHz|2462(\.0)? MHz"; then
                        phy2=$(basename "$wpath")
                        break
                    fi
                done
            fi
            if [ -z "$cur_ch2" ] || { [ "$cur_ch2" = "auto" ] && [ "$cur_mode" != "repeater" ] && [ "$cur_mode" != "wisp" ]; }; then
                cur_ch2=$(pick_clean_non_dfs_channel "$phy2" "2g")
                uci set "wireless.${radio}.channel=${cur_ch2}" 2>/dev/null || true
                changed=1
            fi
            local phy2_info=""
            [ -n "$phy2" ] && command -v iw >/dev/null 2>&1 && phy2_info=$(iw phy "$phy2" info 2>/dev/null || true)
            if [ -z "$cur_ht2" ] || [ "$cur_ht2" = "HT20" ]; then
                if printf '%s' "$phy2_info" | grep -q 'HE Iftypes'; then
                    uci set "wireless.${radio}.htmode=HE20" 2>/dev/null || true
                    changed=1
                fi
            fi
            # Guard 802.11k/v on 2.4 GHz with the same [ RRM ] / hostapd_supports_opt checks used on 5 GHz
            if [ -z "$(uci -q get "wireless.${iface}.ieee80211k")" ] && printf '%s' "$phy2_info" | grep -q '\[ RRM \]'; then
                uci set "wireless.${iface}.ieee80211k=1" 2>/dev/null || true
                uci set "wireless.${iface}.rrm_neighbor_report=1" 2>/dev/null || true
                uci set "wireless.${iface}.rrm_beacon_report=1" 2>/dev/null || true
                _wd_hostapd_supports_opt "bss_transition" && uci set "wireless.${iface}.bss_transition=1" 2>/dev/null || true
                changed=1
            fi
            # Derive legal 2.4 GHz txpower from regdb/country (leave unset when country differs from IN/US and regdb unavailable)
            local cur_txp2 def_txp2
            cur_txp2=$(uci -q get "wireless.${radio}.txpower")
            if [ -z "$cur_txp2" ]; then
                eff_cc=$(uci -q get "wireless.${radio}.country" 2>/dev/null | tr '[:lower:]' '[:upper:]' || true)
                [ -z "$eff_cc" ] && eff_cc="IN"
                def_txp2=$(_wd_reg_txpower "$eff_cc" 2437)
                if [ -n "$def_txp2" ]; then
                    uci set "wireless.${radio}.txpower=${def_txp2}" 2>/dev/null || true
                    changed=1
                fi
            fi
        fi

        if [ "$band" = "5g" ]; then
            cur_ht=$(uci -q get "wireless.${radio}.htmode")
            cur_he160=$(uci -q get "wireless.${radio}.he160_enabled")
            cur_base=$(uci -q get "wireless.${radio}.base_htmode")
            local cur_user_cfg_r
            cur_user_cfg_r=$(uci -q get "wireless.${iface}.user_configured" 2>/dev/null || echo "0")

            case "$cur_ht" in
                HE20|HE40|HE80|HE160|VHT20|VHT40|VHT80|VHT160|HT20|HT40) ;;
                *)
                    if [ "$cur_user_cfg_r" != "1" ]; then
                        cur_ht="HE80"
                        uci set "wireless.${radio}.htmode=HE80" 2>/dev/null || true
                        changed=1
                    fi
                    ;;
            esac

            # Default 5 GHz to zero-wait instant-boot HE80 on a clean non-DFS channel (30 dBm max legal).
            # HE160 remains user-selectable in Bandwidth / HE160 toggle with automatic DFS radar fallback.
            if [ -z "$cur_he160" ]; then
                case "$cur_ht" in
                    HE160|VHT160)
                        # Preserve pre-existing explicit HE160/VHT160 configurations on upgrade
                        uci set "wireless.${radio}.he160_enabled=1" 2>/dev/null || true
                        uci set "wireless.${radio}.he160_confirmed=1" 2>/dev/null || true
                        [ -z "$cur_base" ] && uci set "wireless.${radio}.base_htmode=$([ "$cur_ht" = "VHT160" ] && echo VHT80 || echo HE80)" 2>/dev/null || true
                        ;;
                    *)
                        uci set "wireless.${radio}.he160_enabled=0" 2>/dev/null || true
                        uci set "wireless.${radio}.he160_confirmed=0" 2>/dev/null || true
                        [ -z "$cur_base" ] && uci set "wireless.${radio}.base_htmode=${cur_ht:-HE80}" 2>/dev/null || true
                        ;;
                esac
                changed=1
            elif [ -z "$cur_base" ]; then
                case "$cur_ht" in
                    HE160) uci set "wireless.${radio}.base_htmode=HE80" 2>/dev/null || true ;;
                    VHT160) uci set "wireless.${radio}.base_htmode=VHT80" 2>/dev/null || true ;;
                    *) uci set "wireless.${radio}.base_htmode=${cur_ht}" 2>/dev/null || true ;;
                esac
                changed=1
            fi

            # Resolve phy for 5 GHz hardware-gated defaults
            local phy5=""
            rpath=$(uci -q get "wireless.${radio}.path" 2>/dev/null || true)
            [ -n "$rpath" ] && [ -r /etc/board.json ] && phy5=$(jq -r --arg p "$rpath" '.wlan // {} | to_entries[] | select(.value.path == $p) | .key' /etc/board.json 2>/dev/null | head -n 1)
            [ -n "$phy5" ] || { [ -r /etc/board.json ] && phy5=$(jq -r '.wlan // {} | to_entries[] | select(.value.info.bands["5G"] != null) | .key' /etc/board.json 2>/dev/null | head -n 1); }
            if [ -z "$phy5" ] && command -v iw >/dev/null 2>&1; then
                for wpath in /sys/class/ieee80211/phy*; do
                    [ -d "$wpath" ] || continue
                    if iw phy "$(basename "$wpath")" info 2>/dev/null | grep -qE "5180(\.0)? MHz|Band 2:"; then
                        phy5=$(basename "$wpath")
                        break
                    fi
                done
            fi
            phy_name="$phy5"
            local phy5_info=""
            [ -n "$phy5" ] && command -v iw >/dev/null 2>&1 && phy5_info=$(iw phy "$phy5" info 2>/dev/null || true)

            # Skip DFS channels when channel is set to auto so boot is instant with zero 60s radar wait
            if [ -z "$(uci -q get "wireless.${radio}.acs_exclude_dfs")" ]; then
                uci set "wireless.${radio}.acs_exclude_dfs=1" 2>/dev/null || true
                changed=1
            fi
            # Keep background_radar=0 by default (user opt-in) to avoid mt7915e #958 auth-timeout issues.
            if printf '%s' "$phy5_info" | grep -q 'RADAR_BACKGROUND'; then
                if [ -z "$(uci -q get "wireless.${radio}.background_radar")" ]; then
                    uci set "wireless.${radio}.background_radar=0" 2>/dev/null || true
                    uci set "wireless.${radio}.enable_background_radar=0" 2>/dev/null || true
                    changed=1
                fi
            elif [ "$(uci -q get "wireless.${radio}.background_radar")" = "1" ] || [ "$(uci -q get "wireless.${radio}.enable_background_radar")" = "1" ]; then
                uci delete "wireless.${radio}.background_radar" 2>/dev/null || true
                uci delete "wireless.${radio}.enable_background_radar" 2>/dev/null || true
                changed=1
            fi

            if [ -z "$(uci -q get "wireless.${radio}.he_su_beamformer")" ] && printf '%s' "$phy5_info" | grep -q 'SU Beamformer'; then
                uci set "wireless.${radio}.he_su_beamformer=1" 2>/dev/null || true
                changed=1
            fi
            if [ "$cur_mode" = "repeater" ] || [ "$cur_mode" = "wisp" ]; then
                if [ "$(uci -q get "wireless.${radio}.he_mu_beamformer")" != "0" ]; then
                    uci set "wireless.${radio}.he_mu_beamformer=0" 2>/dev/null || true
                    changed=1
                fi
            elif [ -z "$(uci -q get "wireless.${radio}.he_mu_beamformer")" ] && printf '%s' "$phy5_info" | grep -q 'MU Beamformer'; then
                uci set "wireless.${radio}.he_mu_beamformer=1" 2>/dev/null || true
                changed=1
            fi
            if [ -z "$(uci -q get "wireless.${radio}.he_twt_responder")" ] && printf '%s' "$phy5_info" | grep -q 'TWT Responder'; then
                uci set "wireless.${radio}.he_twt_responder=1" 2>/dev/null || true
                changed=1
            fi
            if [ -z "$(uci -q get "wireless.${radio}.he_bss_color_enabled")" ] && printf '%s' "$phy5_info" | grep -q 'BSS_COLOR'; then
                uci set "wireless.${radio}.he_bss_color_enabled=1" 2>/dev/null || true
                [ -z "$(uci -q get "wireless.${radio}.he_bss_color")" ] && uci set "wireless.${radio}.he_bss_color=${def_bss_color}" 2>/dev/null || true
                changed=1
            fi
            if [ -z "$(uci -q get "wireless.${iface}.ieee80211k")" ] && printf '%s' "$phy5_info" | grep -q '\[ RRM \]'; then
                uci set "wireless.${iface}.ieee80211k=1" 2>/dev/null || true
                uci set "wireless.${iface}.rrm_neighbor_report=1" 2>/dev/null || true
                uci set "wireless.${iface}.rrm_beacon_report=1" 2>/dev/null || true
                _wd_hostapd_supports_opt "bss_transition" && uci set "wireless.${iface}.bss_transition=1" 2>/dev/null || true
                changed=1
            fi
            [ -z "$(uci -q get "wireless.${iface}.uapsd")" ] && { uci set "wireless.${iface}.uapsd=1" 2>/dev/null || true; changed=1; }

            local cur_ch5 cur_txp5 def_txp5 freq5
            cur_ch5=$(uci -q get "wireless.${radio}.channel")
            cur_txp5=$(uci -q get "wireless.${radio}.txpower")
            if [ -z "$cur_ch5" ] || { [ "$cur_ch5" = "auto" ] && [ "$cur_mode" != "repeater" ] && [ "$cur_mode" != "wisp" ]; }; then
                cur_ch5=$(pick_clean_non_dfs_channel "$phy5" "5g")
                uci set "wireless.${radio}.channel=${cur_ch5}" 2>/dev/null || true
                changed=1
            fi
            case "$cur_ch5" in
                36|40|44|48|149|153|157|161|165)
                    if [ -z "$cur_txp5" ]; then
                        eff_cc=$(uci -q get "wireless.${radio}.country" 2>/dev/null | tr '[:lower:]' '[:upper:]' || true)
                        [ -z "$eff_cc" ] && eff_cc="IN"
                        freq5=$((5000 + 5 * cur_ch5))
                        def_txp5=$(_wd_reg_txpower "$eff_cc" "$freq5")
                        if [ -n "$def_txp5" ]; then
                            uci set "wireless.${radio}.txpower=${def_txp5}" 2>/dev/null || true
                            changed=1
                        fi
                    fi
                    ;;
            esac
        fi

        local cur_enc cur_user_cfg cur_src target_ssid
        cur_enc=$(uci -q get "wireless.${iface}.encryption" || echo "none")
        cur_user_cfg=$(uci -q get "wireless.${iface}.user_configured" || echo "0")
        cur_src=$(uci -q get "wireless.${iface}.ssid_source" || echo "")
        # Never overwrite user-configured SSIDs, WPA2/WPA3 networks, mesh-synced SSIDs, or mirrored repeater SSIDs.
        if [ "$cur_user_cfg" != "1" ] && [ "$cur_src" != "user" ] && [ "$cur_src" != "mesh_sync" ] && [ "$cur_src" != "repeater_mirror" ]; then
            if [ -z "$cur_ssid" ] || [ "$cur_ssid" = "OpenWrt" ] || { { [ "$cur_enc" = "none" ] || [ -z "$cur_enc" ]; } && is_maxnet_default_ssid "$cur_ssid"; }; then
                target_ssid=$(get_maxnet_mode_ssid "$band" "$cur_mode" "$mac4")
                if [ "$cur_ssid" != "$target_ssid" ]; then
                    uci set "wireless.${iface}.ssid=${target_ssid}" 2>/dev/null || true
                    uci set "wireless.${iface}.ssid_source=default" 2>/dev/null || true
                    [ -z "$(uci -q get "wireless.${iface}.user_configured")" ] && uci set "wireless.${iface}.user_configured=0" 2>/dev/null || true
                    [ -z "$cur_enc" ] && uci set "wireless.${iface}.encryption=none" 2>/dev/null || true
                    [ "$cur_ssid" = "OpenWrt" ] || [ -z "$cur_ssid" ] && {
                        uci set "wireless.${iface}.encryption=none" 2>/dev/null || true
                        uci delete "wireless.${iface}.key" 2>/dev/null || true
                    }
                    uci set "wireless.${iface}.disabled=0" 2>/dev/null || true
                    uci delete "wireless.${radio}.disabled" 2>/dev/null || true
                    changed=1
                fi
            fi
        fi
    done

    uci commit wireless 2>/dev/null || true
    rm -rf "$lock_dir" 2>/dev/null || true

    if [ "$do_reload" = "reload" ] && [ "$changed" -eq 1 ]; then
        /sbin/wifi reload 2>/dev/null || true
    fi
    return 0
}
