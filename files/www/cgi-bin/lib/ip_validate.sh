#!/bin/sh
# ==============================================================================
# MAXNET Router OS — ip_validate
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# MAXNET Shared IPv4, Subnet Mask, Gateway & DNS Validation Helpers

is_valid_ipv4_syntax() {
    printf '%s' "$1" | awk -F. '
        {
            n++
            if (n != 1 || NF != 4) { bad = 1; next }
            for (i = 1; i <= 4; i++) {
                if ($i !~ /^[0-9]+$/) bad = 1
                else if (length($i) > 1 && substr($i, 1, 1) == "0") bad = 1
                else if ($i + 0 < 0 || $i + 0 > 255) bad = 1
            }
        }
        END { exit (n == 1 && !bad ? 0 : 1) }
    '
}

is_valid_ipv4() {
    is_valid_ipv4_syntax "$1"
}

is_valid_usable_ipv4() {
    is_valid_ipv4_syntax "$1" || return 1
    printf '%s' "$1" | awk -F. '
        {
            o1 = $1 + 0; o2 = $2 + 0; o3 = $3 + 0; o4 = $4 + 0
            if (o1 == 0 || o1 == 127 || o1 >= 224) exit 1
            if (o1 == 169 && o2 == 254) exit 1
            exit 0
        }
    '
}

ipv4_to_int() {
    printf '%s' "$1" | awk -F. '
        NF == 4 {
            printf "%.0f\n", (($1 * 16777216) + ($2 * 65536) + ($3 * 256) + $4)
        }
    '
}

is_valid_subnet_mask() {
    is_valid_ipv4_syntax "$1" || return 1
    printf '%s' "$1" | awk -F. '
        {
            m = ($1 * 16777216) + ($2 * 65536) + ($3 * 256) + $4
            # Valid contiguous host subnet masks from /8 (255.0.0.0) to /30 (255.255.255.252)
            # Build lookup match cleanly without bitwise ops missing in BusyBox awk
            valid = 0
            cur = 4294967292 # 255.255.255.252 (/30)
            p = 4
            for (bits = 30; bits >= 8; bits--) {
                if (m == 4294967296 - p) { valid = 1; break }
                p = p * 2
            }
            exit (valid ? 0 : 1)
        }
    '
}

# Echoes an error message and returns 1 if invalid; returns 0 on valid relation
validate_ipv4_network_relation() {
    _ip="$1"
    _mask="$2"
    _gw="$3"

    if ! is_valid_usable_ipv4 "$_ip"; then
        printf 'Enter a valid unicast IPv4 address (not 0.0.0.0, 127.x, or multicast)'
        return 1
    fi
    if [ -n "$_mask" ] && ! is_valid_subnet_mask "$_mask"; then
        printf 'Enter a valid contiguous subnet mask (e.g. 255.255.255.0)'
        return 1
    fi
    [ -n "$_mask" ] || _mask="255.255.255.0"

    _err=$(awk -v ip="$_ip" -v mask="$_mask" -v gw="$_gw" '
        function to_int(s,    a) {
            split(s, a, ".")
            return (a[1] * 16777216) + (a[2] * 65536) + (a[3] * 256) + a[4]
        }
        function net_of(v, m) {
            # Floor division using mask size derived from (2^32 - m)
            sz = 4294967296 - m
            return int(v / sz) * sz
        }
        BEGIN {
            ip_n = to_int(ip)
            m_n = to_int(mask)
            sz = 4294967296 - m_n
            net_ip = net_of(ip_n, m_n)
            bcast_ip = net_ip + sz - 1
            if (ip_n == net_ip || ip_n == bcast_ip) {
                print "IP address cannot be the subnet network or broadcast address"
                exit 1
            }
            if (gw != "") {
                gw_n = to_int(gw)
                if (gw == ip) {
                    print "Gateway IP cannot be the same as the device IP"
                    exit 1
                }
                if (gw_n == net_ip || gw_n == bcast_ip) {
                    print "Gateway IP cannot be the subnet network or broadcast address"
                    exit 1
                }
                if (net_of(gw_n, m_n) != net_ip) {
                    print "Gateway IP must be inside the same subnet"
                    exit 1
                }
            }
            exit 0
        }
    ')
    if [ $? -ne 0 ]; then
        printf '%s' "$_err"
        return 1
    fi
    return 0
}

is_valid_ipv6() {
    _v6="$1"
    printf '%s' "$_v6" | awk '
        {
            ln++
            if (ln != 1) { bad = 1; next }
            s = tolower($0)
            if (s == "" || s == "::" || s == "::1") { bad = 1; next }
            if (length(s) > 45 || s ~ /[^0-9a-f:]/) { bad = 1; next }
            if (index(s, ":::") > 0) { bad = 1; next }
            # Count "::" occurrences
            tmp = s
            dc = gsub(/::/, "::", tmp)
            if (dc > 1) { bad = 1; next }
            # Reject single leading/trailing colon unless part of ::
            if ((substr(s, 1, 1) == ":" && substr(s, 1, 2) != "::") ||
                (substr(s, length(s), 1) == ":" && substr(s, length(s) - 1, 2) != "::")) { bad = 1; next }
            n = split(s, grp, ":")
            if (dc == 0 && n != 8) { bad = 1; next }
            if (dc == 1 && n > 8) { bad = 1; next }
            non_empty = 0
            for (i = 1; i <= n; i++) {
                if (grp[i] != "") {
                    if (length(grp[i]) > 4 || grp[i] !~ /^[0-9a-f]+$/) { bad = 1; next }
                    non_empty++
                }
            }
            if (non_empty == 0) { bad = 1; next }
        }
        END { exit (ln == 1 && !bad ? 0 : 1) }
    '
}

# Normalizes comma/space-separated DNS entries and echoes normalized string on success.
# Usage: norm=$(normalize_dns_list "$raw" [allow_ipv6=1]) || return 1
normalize_dns_list() {
    _raw="$1"
    _allow_v6="${2:-1}"
    _clean=$(printf '%s' "$_raw" | tr ',' ' ' | tr '\t\r\n' '   ')
    _lan_ips=""
    if type get_runtime_lan_ip >/dev/null 2>&1; then
        _lan_ips="$(get_runtime_lan_ip 2>/dev/null || true)"
    fi
    if command -v uci >/dev/null 2>&1; then
        _u_lip=$(uci -q get network.lan.ipaddr 2>/dev/null | awk '{print $1}' | cut -d/ -f1 || true)
        [ -n "$_u_lip" ] && _lan_ips="${_lan_ips} ${_u_lip}"
    fi
    if command -v ip >/dev/null 2>&1; then
        _b_lips=$(ip -o addr show dev br-lan 2>/dev/null | awk '{split($4,a,"/"); print tolower(a[1])}' | tr '\n' ' ' || true)
        [ -n "$_b_lips" ] && _lan_ips="${_lan_ips} ${_b_lips}"
    fi
    _lan_ips=$(printf '%s' "$_lan_ips" | tr 'A-F' 'a-f')
    _out=""
    _cnt=0
    for _srv in $_clean; do
        [ -n "$_srv" ] || continue
        _cnt=$((_cnt + 1))
        [ "$_cnt" -le 4 ] || return 1
        if is_valid_usable_ipv4 "$_srv"; then
            :
        elif [ "$_allow_v6" = "1" ] && is_valid_ipv6 "$_srv"; then
            :
        else
            return 1
        fi
        _srv_low=$(printf '%s' "$_srv" | tr 'A-F' 'a-f')
        case "$_srv_low" in
            127.*|0.0.0.0|::1|::|0:0:0:0:0:0:0:1|0:0:0:0:0:0:0:0|0000:0000:0000:0000:0000:0000:0000:0001|0000:0000:0000:0000:0000:0000:0000:0000|::ffff:127.*)
                return 1
                ;;
        esac
        case " $_lan_ips " in
            *" $_srv_low "*) return 1 ;;
        esac
        case " $_out " in
            *" $_srv "*) ;;
            *) _out="${_out:+$_out }$_srv" ;;
        esac
    done
    [ "$_cnt" -gt 0 ] || return 1
    printf '%s' "$_out"
    return 0
}
