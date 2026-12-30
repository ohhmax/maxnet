#!/bin/sh
# MAXNET shared USB tethering protocol detection, Samsung NCM compatibility profile, and safe rollback helpers.

usb_tether_sys_val() {
    local _v=""
    if [ -r "$1" ]; then
        IFS= read -r _v < "$1" 2>/dev/null || true
    fi
    printf '%s' "${_v:-${2:-}}"
}

usb_tether_find_dev_dir() {
    local _ser="$1" _d _s
    for _d in /sys/bus/usb/devices/*; do
        [ -d "$_d" ] || continue
        [ -f "$_d/idVendor" ] || continue
        if [ -n "$_ser" ] && [ "$_ser" != "default" ]; then
            _s=$(usb_tether_sys_val "$_d/serial" "")
            [ "$_s" = "$_ser" ] && { printf '%s' "$_d"; return 0; }
        fi
    done
    # Fallback: match single attached smartphone gadget if serial not provided (restrict e0 to RNDIS e0/01/03, never BT e0/01/01)
    local _cls _sub _pro
    for _d in /sys/bus/usb/devices/*; do
        [ -d "$_d" ] || continue
        for _if in "$_d"/*:*/bInterfaceClass; do
            [ -r "$_if" ] || continue
            _cls=$(usb_tether_sys_val "$_if" "")
            _sub=$(usb_tether_sys_val "${_if%/*}/bInterfaceSubClass" "")
            _pro=$(usb_tether_sys_val "${_if%/*}/bInterfaceProtocol" "")
            if [ "$_cls" = "02" ] || { [ "$_cls" = "e0" ] && [ "$_sub" = "01" ] && [ "$_pro" = "03" ]; }; then
                printf '%s' "$_d"
                return 0
            fi
        done
    done
    return 1
}

usb_tether_verify_host_ncm() {
    local _ser="$1" _dev_dir _if _cls _sub _drv
    _dev_dir=$(usb_tether_find_dev_dir "$_ser") || return 1
    for _if in "$_dev_dir"/*:*; do
        [ -d "$_if" ] || continue
        _cls=$(usb_tether_sys_val "$_if/bInterfaceClass" "")
        _sub=$(usb_tether_sys_val "$_if/bInterfaceSubClass" "")
        if [ "$_cls" = "02" ] && [ "$_sub" = "0d" ]; then
            if [ -L "$_if/driver" ]; then
                _drv=$(basename "$(readlink "$_if/driver" 2>/dev/null)" 2>/dev/null)
                [ "$_drv" = "cdc_ncm" ] && return 0
            fi
        fi
    done
    return 1
}

usb_tether_detect_adb_profile() {
    # Sets global _UT_TARGET_PROTO ("ncm"|"rndis"|"ecm") and _UT_NCM_PROFILE ("native"|"samsung_force"|"none")
    local _ser="$1" _teth_dump="$2" _conf_proto="${3:-auto}"
    local _dev_dir _vid _mfg _sam_cap_file _is_sam=0 _has_rc_ncm=0

    _UT_TARGET_PROTO="rndis"
    _UT_NCM_PROFILE="none"

    case "$_conf_proto" in
        rndis)
            _UT_TARGET_PROTO="rndis"
            return 0
            ;;
        ecm)
            _UT_TARGET_PROTO="ecm"
            return 0
            ;;
        auto|ncm|'')
            ;;
        *)
            _UT_TARGET_PROTO="rndis"
            return 0
            ;;
    esac

    local _safe_ser
    _safe_ser=$(printf '%s' "$_ser" | tr -cd 'A-Za-z0-9.:_-')
    case "$_safe_ser" in ''|-*) _safe_ser="default" ;; esac
    [ -f "/tmp/usb_ncm_unsupported_${_safe_ser}" ] && return 0

    # 1. Native AOSP / Pixel CDC-NCM advertisement
    if printf '%s\n' "$_teth_dump" | grep -qE "tetherableNcmRegexs:[[:space:]]*\[[^]]+\]"; then
        _UT_TARGET_PROTO="ncm"
        _UT_NCM_PROFILE="native"
        return 0
    fi

    # 2. Samsung CDC-NCM compatibility profile (requires Tether_force_usb_functions + usb\d regex + ConfigFS ncm.0 in init rc)
    if printf '%s\n' "$_teth_dump" | grep -q "mUsbTetheringFunction:" && \
       printf '%s\n' "$_teth_dump" | grep -qE "tetherableUsbRegexs:.*usb\\\\?d"; then
        _dev_dir=$(usb_tether_find_dev_dir "$_ser" || true)
        _vid=""
        [ -n "$_dev_dir" ] && _vid=$(usb_tether_sys_val "$_dev_dir/idVendor" "")
        if [ "$_vid" = "04e8" ]; then
            _is_sam=1
        else
            _mfg=$(timeout 3 adb -s "$_ser" shell getprop ro.product.manufacturer 2>/dev/null | tr -d '\r\n ' | tr '[:upper:]' '[:lower:]')
            case "$_mfg" in *samsung*) _is_sam=1 ;; esac
        fi

        if [ "$_is_sam" -eq 1 ]; then
            _sam_cap_file="/tmp/usb_ncm_sam_capable_${_safe_ser}"
            if [ -f "$_sam_cap_file" ]; then
                _has_rc_ncm=$(usb_tether_sys_val "$_sam_cap_file" "0")
            else
                if timeout 4 adb -s "$_ser" shell "grep -qE 'functions/ncm|sys\.usb\.config=ncm' /vendor/etc/init/hw/init*.rc /system/etc/init/hw/init*.rc 2>/dev/null" 2>/dev/null; then
                    _has_rc_ncm=1
                else
                    _has_rc_ncm=0
                fi
                printf '%s\n' "$_has_rc_ncm" > "$_sam_cap_file" 2>/dev/null || true
            fi
            if [ "$_has_rc_ncm" = "1" ]; then
                _UT_TARGET_PROTO="ncm"
                _UT_NCM_PROFILE="samsung_force"
                return 0
            fi
        fi
    fi

    # Not NCM-capable: mark negative cache cleanly and preserve RNDIS
    touch "/tmp/usb_ncm_unsupported_${_safe_ser}" 2>/dev/null || true
    _UT_TARGET_PROTO="rndis"
    _UT_NCM_PROFILE="none"
    return 0
}

usb_tether_prepare_android_ncm() {
    local _ser="$1" _ncm_profile="$2" _cur_force _safe_ser
    [ "$_ncm_profile" = "samsung_force" ] || return 0
    _safe_ser=$(printf '%s' "$_ser" | tr -cd 'A-Za-z0-9.:_-')
    case "$_safe_ser" in ''|-*|default) return 1 ;; esac
    _cur_force=$(timeout 3 adb -s "$_safe_ser" shell settings get global tether_force_usb_functions 2>/dev/null | tr -d '\r\n ')
    if [ "$_cur_force" != "1" ]; then
        timeout 4 adb -s "$_safe_ser" shell settings put global tether_force_usb_functions 1 >/dev/null 2>&1 || return 1
    fi
    touch "/tmp/usb_ncm_forced_${_safe_ser}" 2>/dev/null || true
    return 0
}

usb_tether_clear_forced_ncm() {
    local _ser="$1" _safe_ser
    _safe_ser=$(printf '%s' "$_ser" | tr -cd 'A-Za-z0-9.:_-')
    case "$_safe_ser" in ''|-*|default) return 0 ;; esac
    if [ -f "/tmp/usb_ncm_forced_${_safe_ser}" ]; then
        timeout 4 adb -s "$_safe_ser" shell settings delete global tether_force_usb_functions >/dev/null 2>&1 || true
        rm -f "/tmp/usb_ncm_forced_${_safe_ser}" 2>/dev/null || true
    fi
}

usb_tether_rollback_to_rndis() {
    local _ser="$1" _safe_ser
    _safe_ser=$(printf '%s' "$_ser" | tr -cd 'A-Za-z0-9.:_-')
    case "$_safe_ser" in ''|-*|default) return 1 ;; esac
    touch "/tmp/usb_ncm_unsupported_${_safe_ser}" 2>/dev/null || true
    usb_tether_clear_forced_ncm "$_safe_ser"
    timeout 4 adb -s "$_safe_ser" shell 'svc usb setFunctions ""' >/dev/null 2>&1 || true
    sleep 3
    timeout 6 adb -s "$_safe_ser" wait-for-device >/dev/null 2>&1 || true
    timeout 5 adb -s "$_safe_ser" shell svc usb setFunctions rndis >/dev/null 2>&1 || true
}

usb_tether_iface_section() {
    case "$1" in
        usb0) printf 'wan_usb' ;;
        usb[1-5]) printf 'wan_%s' "$1" ;;
        ncm*|rndis*|wwan*)
            if command -v uci >/dev/null 2>&1 && uci -q get "network.wan_${1}" >/dev/null 2>&1; then
                printf 'wan_%s' "$1"
            elif [ "$1" = "wwan0" ] && command -v uci >/dev/null 2>&1 && uci -q get network.wwan >/dev/null 2>&1; then
                printf 'wwan'
            else
                printf 'wan_usb'
            fi
            ;;
        *) printf 'wan_usb' ;;
    esac
}

usb_tether_apply_dns_uci() {
    # Usage: usb_tether_apply_dns_uci "<space-separated dns list>" "<strict 0|1>"
    local _dns_list="$1" _strict="${2:-0}" _uif _nsec _ds
    for _uif in usb0 usb1 usb2 usb3 usb4 usb5; do
        _nsec=$(usb_tether_iface_section "$_uif")
        uci -q get "network.$_nsec" >/dev/null 2>&1 || continue
        if [ -n "$_dns_list" ]; then
            uci -q set "network.${_nsec}.peerdns=0"
            uci -q delete "network.${_nsec}.dns"
            for _ds in $_dns_list; do
                uci -q add_list "network.${_nsec}.dns=${_ds}"
            done
        elif [ "$_strict" = "1" ]; then
            uci -q delete "network.${_nsec}.dns"
            uci -q set "network.${_nsec}.peerdns=0"
        else
            uci -q delete "network.${_nsec}.dns"
            uci -q set "network.${_nsec}.peerdns=1"
        fi
    done
    uci commit network 2>/dev/null || true
}

usb_tether_json_esc() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n\r\t' '   '
}

usb_tether_write_state() {
    # Writes /tmp/usb_tether_state.json atomically
    local _proto_mode="$1" _act_proto="$2" _act_drv="$3" _profile="$4" _vid_pid="$5" \
          _serial="$6" _iface="$7" _teth_act="$8" _v4="$9" _v6="${10}" _gw_ok="${11}" \
          _fails="${12}" _loop_g="${13}" _rec_ts="${14}" _rec_act="${15}" _rec_rsn="${16}" _last_err="${17}"
    local _now _tmp="/tmp/usb_tether_state.json.tmp.$$"
    _now=$(date +%s 2>/dev/null || echo 0)
    printf '{"ts":%s,"protocol_mode":"%s","active_protocol":"%s","active_driver":"%s","active_profile":"%s","vid_pid":"%s","serial":"%s","tether_iface":"%s","tether_active":%s,"v4_up":%s,"v6_up":%s,"gw_ok":%s,"fail_count":%s,"loop_guard_active":%s,"last_recovery_ts":%s,"last_recovery_action":"%s","last_recovery_reason":"%s","last_error":"%s"}\n' \
        "$_now" \
        "$(usb_tether_json_esc "$_proto_mode")" \
        "$(usb_tether_json_esc "$_act_proto")" \
        "$(usb_tether_json_esc "$_act_drv")" \
        "$(usb_tether_json_esc "$_profile")" \
        "$(usb_tether_json_esc "$_vid_pid")" \
        "$(usb_tether_json_esc "$_serial")" \
        "$(usb_tether_json_esc "$_iface")" \
        "${_teth_act:-0}" "${_v4:-0}" "${_v6:-0}" "${_gw_ok:-0}" \
        "${_fails:-0}" "${_loop_g:-0}" "${_rec_ts:-0}" \
        "$(usb_tether_json_esc "$_rec_act")" \
        "$(usb_tether_json_esc "$_rec_rsn")" \
        "$(usb_tether_json_esc "$_last_err")" > "$_tmp" 2>/dev/null && \
    mv -f "$_tmp" /tmp/usb_tether_state.json 2>/dev/null || rm -f "$_tmp" 2>/dev/null
}
