#!/bin/sh
# Shared MAXNET Wi-Fi radio and default SSID initializer.
# Configures only radios whose default interface is unconfigured or still 'OpenWrt'.

apply_maxnet_wifi_defaults() {
    local do_reload="$1"
    local lock_dir="/tmp/.maxnet_wifi_defaults.lock"
    local wait_i=0
    while ! mkdir "$lock_dir" 2>/dev/null; do
        wait_i=$((wait_i + 1))
        [ "$wait_i" -ge 30 ] && return 0
        sleep 1
    done

    [ -s /etc/config/wireless ] || /sbin/wifi config 2>/dev/null || true
    if [ ! -s /etc/config/wireless ]; then
        rmdir "$lock_dir" 2>/dev/null || true
        return 0
    fi

    local is_mtk=0 changed=0 radio band iface cur_ssid cur_cc cur_ht
    grep -qiE 'mediatek|filogic' /proc/device-tree/compatible /tmp/sysinfo/board_name 2>/dev/null && is_mtk=1

    for radio in $(uci -q show wireless | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device$/\1/p'); do
        band=$(uci -q get "wireless.${radio}.band")
        iface="default_${radio}"
        uci -q get "wireless.${iface}" >/dev/null 2>&1 || continue

        cur_ssid=$(uci -q get "wireless.${iface}.ssid")
        cur_cc=$(uci -q get "wireless.${radio}.country")

        if [ -z "$cur_cc" ] || [ "$cur_cc" = "00" ]; then
            uci set "wireless.${radio}.country=US" 2>/dev/null || true
            changed=1
        fi
        if [ "$(uci -q get "wireless.${radio}.noscan")" != "1" ]; then
            uci set "wireless.${radio}.noscan=1" 2>/dev/null || true
            changed=1
        fi
        uci set "wireless.${radio}.legacy_rates=0" 2>/dev/null || true
        uci set "wireless.${iface}.multicast_to_unicast=0" 2>/dev/null || true
        [ -z "$(uci -q get "wireless.${iface}.isolate")" ] && uci set "wireless.${iface}.isolate=0" 2>/dev/null || true
        uci set "wireless.${iface}.disassoc_low_ack=1" 2>/dev/null || true

        if [ "$band" = "5g" ]; then
            cur_ht=$(uci -q get "wireless.${radio}.htmode")
            if [ -z "$cur_ht" ] || [ "$cur_ht" = "HE20" ] || [ "$cur_ht" = "HT20" ]; then
                uci set "wireless.${radio}.htmode=HE80" 2>/dev/null || true
                changed=1
            fi
            if [ "$is_mtk" -eq 1 ]; then
                uci set "wireless.${radio}.background_radar=1" 2>/dev/null || true
            fi
            uci set "wireless.${radio}.he_su_beamformer=1" 2>/dev/null || true
            uci set "wireless.${radio}.he_mu_beamformer=1" 2>/dev/null || true
            local cur_ch5 cur_txp5
            cur_ch5=$(uci -q get "wireless.${radio}.channel")
            cur_txp5=$(uci -q get "wireless.${radio}.txpower")
            case "$cur_ch5" in
                149|153|157|161|165)
                    if [ "$cur_txp5" = "23" ]; then
                        uci set "wireless.${radio}.txpower=30" 2>/dev/null || true
                        changed=1
                    fi
                    ;;
            esac
        fi

        if [ -z "$cur_ssid" ] || [ "$cur_ssid" = "OpenWrt" ]; then
            if [ "$band" = "5g" ]; then
                uci set "wireless.${iface}.ssid=MAXNET-5G" 2>/dev/null || true
            else
                uci set "wireless.${iface}.ssid=MAXNET" 2>/dev/null || true
            fi
            uci set "wireless.${iface}.encryption=none" 2>/dev/null || true
            uci delete "wireless.${iface}.key" 2>/dev/null || true
            uci set "wireless.${iface}.disabled=0" 2>/dev/null || true
            uci delete "wireless.${radio}.disabled" 2>/dev/null || true
            changed=1
        fi
    done

    uci commit wireless 2>/dev/null || true
    rmdir "$lock_dir" 2>/dev/null || true

    if [ "$do_reload" = "reload" ] && [ "$changed" -eq 1 ]; then
        /sbin/wifi reload 2>/dev/null || true
    fi
    return 0
}
