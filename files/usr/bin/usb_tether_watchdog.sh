#!/bin/sh
# ==============================================================================
# MAXNET Router OS — usb_tether_watchdog
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# USB 3.0 Tethering Self-Healing Watchdog (Intelligent State Guard & High-Speed Protocol Orchestrator)
export HOME=/root
export ADB_VENDOR_KEYS=/root/.android
export ADB_MDNS_OPENSCREEN=0

[ -r /lib/functions/maxnet_usb_tether.sh ] && . /lib/functions/maxnet_usb_tether.sh

PIDFILE="/var/run/usb_tether_watchdog.pid"
LOCKDIR="/var/lock/usb_tether_watchdog.lock"
mkdir -p /var/run /var/lock 2>/dev/null || true
if ! mkdir "$LOCKDIR" 2>/dev/null; then
    _old_pid=$(cat "$PIDFILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$_old_pid" ] && [ "$_old_pid" != "$$" ] && kill -0 "$_old_pid" 2>/dev/null; then
        _pcmd=$(tr '\0' ' ' < "/proc/$_old_pid/cmdline" 2>/dev/null || true)
        case "$_pcmd" in *usb_tether_watchdog*) exit 0 ;; esac
    fi
    rm -rf "$LOCKDIR" 2>/dev/null || true
    mkdir "$LOCKDIR" 2>/dev/null || exit 0
fi
printf '%s\n' "$$" > "$PIDFILE" 2>/dev/null || true
SLEEP_PID=""
cleanup_watchdog() {
    [ -n "$SLEEP_PID" ] && kill "$SLEEP_PID" 2>/dev/null || true
    rm -rf "$LOCKDIR" "$PIDFILE" 2>/dev/null || true
}
trap 'cleanup_watchdog' EXIT
trap 'cleanup_watchdog; exit 0' INT TERM

FAIL_COUNT=0
LAST_V6_SOLICIT=0
LAST_V6_AUDIT=0
LAST_AUTH_BOUNCE=0
LAST_TETH_RECOVERY=0
LAST_NETD_WARN=0
LAST_REC_TS=0
LAST_REC_ACTION="none"
LAST_REC_REASON=""
LAST_ERR=""
LOOP_GUARD_ACTIVE=0
REC_WIN_START=0
REC_WIN_CNT=0
ACTIVE_PROFILE="none"
NCM_FALLBACK_CNT=0
LAST_NCM_SER=""
LAST_TETHER_BUS=""
LAST_TETHER_VIDPID=""
LAST_TETHER_FILE="/tmp/.maxnet_last_tether_dev"
if [ -r "$LAST_TETHER_FILE" ]; then
    IFS='|' read -r LAST_TETHER_BUS LAST_TETHER_VIDPID < "$LAST_TETHER_FILE" 2>/dev/null || true
fi

track_tether_usb_dev() {
    local _if="$1" _devd="" _bus="" _vp="" _vid="" _pid=""
    [ -n "$_if" ] && [ -d "/sys/class/net/$_if" ] || return 0
    _devd=$(readlink -f "/sys/class/net/$_if/device/.." 2>/dev/null || true)
    if [ -n "$_devd" ] && [ -f "$_devd/idVendor" ]; then
        _bus=$(basename "$_devd")
        _vid=$(read_sys_val "$_devd/idVendor" "")
        _pid=$(read_sys_val "$_devd/idProduct" "")
        [ -n "$_vid" ] && [ -n "$_pid" ] && _vp="${_vid}:${_pid}"
        if [ -n "$_bus" ] && { [ "$_bus" != "$LAST_TETHER_BUS" ] || [ "$_vp" != "$LAST_TETHER_VIDPID" ]; }; then
            LAST_TETHER_BUS="$_bus"
            LAST_TETHER_VIDPID="$_vp"
            printf '%s|%s\n' "$LAST_TETHER_BUS" "$LAST_TETHER_VIDPID" > "${LAST_TETHER_FILE}.tmp.$$" 2>/dev/null \
                && mv -f "${LAST_TETHER_FILE}.tmp.$$" "$LAST_TETHER_FILE" 2>/dev/null \
                || rm -f "${LAST_TETHER_FILE}.tmp.$$" 2>/dev/null || true
        fi
    fi
}

wd_record_recovery() {
    local _act="$1" _rsn="$2" _now
    _now=$(date +%s 2>/dev/null || echo 0)
    LAST_REC_TS="$_now"
    LAST_REC_ACTION="$_act"
    LAST_REC_REASON="$_rsn"
    if [ "$REC_WIN_START" -eq 0 ] || [ $((_now - REC_WIN_START)) -gt 180 ]; then
        REC_WIN_START="$_now"
        REC_WIN_CNT=1
        LOOP_GUARD_ACTIVE=0
    else
        REC_WIN_CNT=$((REC_WIN_CNT + 1))
        [ "$REC_WIN_CNT" -gt 3 ] && LOOP_GUARD_ACTIVE=1
    fi
}

wd_emit_state() {
    local _p_mode="$1" _if="$2" _t_act="$3" _v4="$4" _v6="$5" _gw_ok="$6"
    local _drv="none" _ap="Disconnected" _vp="" _ser="" _devd=""
    if [ -n "$_if" ] && [ -d "/sys/class/net/$_if" ]; then
        [ -L "/sys/class/net/$_if/device/driver" ] && _drv=$(basename "$(readlink "/sys/class/net/$_if/device/driver" 2>/dev/null)" 2>/dev/null)
        case "$_drv" in
            cdc_ncm) _ap="CDC-NCM" ;;
            rndis_host) _ap="RNDIS" ;;
            cdc_ether) _ap="CDC-ECM" ;;
            "") _ap="USB" ;;
            *) _ap="$_drv" ;;
        esac
        _devd=$(readlink -f "/sys/class/net/$_if/device/.." 2>/dev/null || true)
        if [ -n "$_devd" ] && [ -f "$_devd/idVendor" ]; then
            _vp="$(read_sys_val "$_devd/idVendor" "")":"$(read_sys_val "$_devd/idProduct" "")"
            _ser=$(read_sys_val "$_devd/serial" "")
        fi
    elif command -v usb_tether_find_dev_dir >/dev/null 2>&1; then
        _devd=$(usb_tether_find_dev_dir "" 2>/dev/null || true)
        if [ -n "$_devd" ] && [ -f "$_devd/idVendor" ]; then
            _vp="$(read_sys_val "$_devd/idVendor" "")":"$(read_sys_val "$_devd/idProduct" "")"
            _ser=$(read_sys_val "$_devd/serial" "")
        fi
    fi
    if [ "$LOOP_GUARD_ACTIVE" -eq 1 ]; then
        _now_lg=$(date +%s 2>/dev/null || echo 0)
        [ $((_now_lg - REC_WIN_START)) -gt 180 ] && LOOP_GUARD_ACTIVE=0
    fi
    command -v usb_tether_write_state >/dev/null 2>&1 && \
        usb_tether_write_state "$_p_mode" "$_ap" "$_drv" "$ACTIVE_PROFILE" "$_vp" "$_ser" "${_if:-usb0}" \
            "${_t_act:-0}" "${_v4:-0}" "${_v6:-0}" "${_gw_ok:-0}" "${FAIL_COUNT:-0}" \
            "${LOOP_GUARD_ACTIVE:-0}" "${LAST_REC_TS:-0}" "$LAST_REC_ACTION" "$LAST_REC_REASON" "$LAST_ERR"
}

wd_probe_usb_v4() {
    local _if="$1" _tgts="$2" _t
    for _t in $_tgts; do
        [ -n "$_t" ] || continue
        ping -c 1 -W 2 -I "$_if" "$_t" >/dev/null 2>&1 && return 0
    done
    if command -v curl >/dev/null 2>&1; then
        curl --interface "$_if" -4 -sI --max-time 3 https://1.1.1.1 >/dev/null 2>&1 && return 0
    fi
    return 1
}

wd_probe_usb_v6() {
    local _if="$1" _tgts="$2" _t
    for _t in $_tgts; do
        [ -n "$_t" ] || continue
        ping6 -c 1 -W 2 -I "$_if" "$_t" >/dev/null 2>&1 && return 0
    done
    return 1
}

read_sys_val() {
    local _v=""
    if [ -r "$1" ]; then
        IFS= read -r _v < "$1" 2>/dev/null || true
    fi
    printf '%s' "${_v:-${2:-}}"
}

get_teth_gw() {
    local _if="$1" _gw="" _nsec="wan_usb"
    _gw=$(ip -4 route show table all dev "$_if" 2>/dev/null | awk '/^default/ {for(i=1;i<=NF;i++) if($i=="via"){print $(i+1); exit}}')
    if [ -z "$_gw" ]; then
        if command -v usb_tether_iface_section >/dev/null 2>&1; then
            _nsec=$(usb_tether_iface_section "$_if")
        else
            case "$_if" in
                usb[1-5]) _nsec="wan_usb${_if#usb}" ;;
            esac
        fi
        _gw=$(ubus -t 2 call "network.interface.${_nsec}" status 2>/dev/null | jq -r '[.route[]?, .inactive.route[]?] | map(select(.target == "0.0.0.0" and (.nexthop // "") != "")) | .[0].nexthop // empty' 2>/dev/null)
    fi
    printf '%s' "$_gw"
}

get_usb_bus_node() {
    local _if="$1" _n=""
    _n=$(readlink -f "/sys/class/net/$_if/device/.." 2>/dev/null)
    if [ -n "$_n" ] && [ -f "$_n/authorized" ] && [ "$(read_sys_val "$_n/bDeviceClass" "")" != "09" ]; then
        printf '%s' "$_n"
        return 0
    fi
    _n=$(readlink -f "/sys/class/net/$_if/device/../.." 2>/dev/null)
    if [ -n "$_n" ] && [ -f "$_n/authorized" ] && [ "$(read_sys_val "$_n/bDeviceClass" "")" != "09" ]; then
        printf '%s' "$_n"
        return 0
    fi
    return 1
}

get_adb_ser_for_if() {
    local _if="$1" _list="${2:-}" _sys_ser="" _ser="" _cnt=0
    if [ -z "$_list" ]; then
        _list=$(timeout 4 adb devices 2>/dev/null || true)
    fi
    if [ -n "$_if" ] && [ -r "/sys/class/net/$_if/device/../serial" ]; then
        _sys_ser=$(read_sys_val "/sys/class/net/$_if/device/../serial" "" | tr -cd 'A-Za-z0-9.:_-')
        case "$_sys_ser" in ''|-*|default|unknown) _sys_ser="" ;; esac
    fi
    if [ -n "$_sys_ser" ] && printf '%s\n' "$_list" | awk -v s="$_sys_ser" 'NF>=2 && $2=="device" && $1==s {found=1; exit} END{exit !found}'; then
        printf '%s' "$_sys_ser"
        return 0
    fi
    _cnt=$(printf '%s\n' "$_list" | awk 'NF>=2 && $2=="device"{c++} END{print c+0}')
    if [ "$_cnt" -eq 1 ]; then
        _ser=$(printf '%s\n' "$_list" | awk 'NF>=2 && $2=="device"{print $1; exit}' | tr -cd 'A-Za-z0-9.:_-')
        case "$_ser" in ''|-*|default|unknown) return 1 ;; esac
        printf '%s' "$_ser"
        return 0
    fi
    return 1
}

ensure_usb_ipv6() {
    local _if _cur_pfx _prev_pfx _carrier _ra _need_audit=0 now_s
    now_s=$(date +%s 2>/dev/null || echo 0)
    if [ $((now_s - LAST_V6_AUDIT)) -ge 30 ]; then
        LAST_V6_AUDIT="$now_s"
        _need_audit=1
    fi
    for _if in usb0 usb1 usb2 usb3 usb4 usb5 ncm0 rndis0; do
        [ -d "/sys/class/net/$_if" ] || continue
        _carrier=$(read_sys_val "/sys/class/net/$_if/carrier" "0")
        [ "$_carrier" = "1" ] || continue
        _ra=$(read_sys_val "/proc/sys/net/ipv6/conf/$_if/accept_ra" "0")
        if [ "$_ra" != "2" ]; then
            sysctl -w "net.ipv6.conf.$_if.disable_ipv6=0" >/dev/null 2>&1 || true
            sysctl -w "net.ipv6.conf.$_if.accept_ra=2" >/dev/null 2>&1 || true
            sysctl -w "net.ipv6.conf.$_if.accept_ra_defrtr=1" >/dev/null 2>&1 || true
            sysctl -w "net.ipv6.conf.$_if.accept_ra_pinfo=1" >/dev/null 2>&1 || true
            sysctl -w "net.ipv6.conf.$_if.router_solicitations=3" >/dev/null 2>&1 || true
            sysctl -w "net.ipv6.conf.$_if.proxy_ndp=1" >/dev/null 2>&1 || true
            ip link set "$_if" allmulticast on 2>/dev/null || true
            logger -t usb_watchdog "Restored accept_ra=2 on $_if"
            _need_audit=1
        fi
        [ "$_need_audit" -eq 1 ] || continue
        if ! ip -6 route show dev "$_if" 2>/dev/null | grep -q '^default'; then
            if [ $((now_s - LAST_V6_SOLICIT)) -ge 45 ]; then
                LAST_V6_SOLICIT="$now_s"
                logger -t usb_watchdog "No IPv6 default route on $_if; soliciting router advertisement..."
                # Never drop accept_ra=0 on an interface with an active global address; solicit RA cleanly
                if ! ip -6 addr show dev "$_if" scope link 2>/dev/null | grep -q 'inet6 fe80:'; then
                    sysctl -w "net.ipv6.conf.$_if.disable_ipv6=1" >/dev/null 2>&1 || true
                    sysctl -w "net.ipv6.conf.$_if.disable_ipv6=0" >/dev/null 2>&1 || true
                elif ! ip -6 addr show dev "$_if" scope global 2>/dev/null | grep -q 'inet6 [23]'; then
                    sysctl -w "net.ipv6.conf.$_if.accept_ra=0" >/dev/null 2>&1 || true
                fi
                sysctl -w "net.ipv6.conf.$_if.accept_ra=2" >/dev/null 2>&1 || true
                sysctl -w "net.ipv6.conf.$_if.accept_ra_defrtr=1" >/dev/null 2>&1 || true
                sysctl -w "net.ipv6.conf.$_if.accept_ra_pinfo=1" >/dev/null 2>&1 || true
                sysctl -w "net.ipv6.conf.$_if.router_solicitations=3" >/dev/null 2>&1 || true
                ip link set "$_if" allmulticast on 2>/dev/null || true
                command -v rdisc6 >/dev/null 2>&1 && timeout 3 rdisc6 -1 -r 1 -w 1500 "$_if" >/dev/null 2>&1 || true
            fi
        fi
        _cur_pfx=$(ip -6 addr show dev "$_if" scope global 2>/dev/null | awk '
            /inet6 [23][0-9a-fA-F:]+/ { addr=$2; sub(/\/.*/, "", addr); next }
            addr != "" && /valid_lft/ {
                if ($0 ~ /preferred_lft 0sec/) { addr=""; next }
                vl=0; for(i=1;i<=NF;i++) if($i=="valid_lft") { v=$(i+1); gsub(/[^0-9]/,"",v); vl=(v==""?999999:v+0) }
                if (vl > best_vl) { best_vl=vl; best_addr=addr }
                addr=""
            }
            END {
                if (best_addr == "") exit
                if (index(best_addr, "::") > 0) {
                    split(best_addr, lr, "::")
                    nl = (lr[1]==""?0:split(lr[1], l, ":")); nr = (lr[2]==""?0:split(lr[2], r, ":"))
                    z = 8 - nl - nr; k = 0
                    for (i=1; i<=nl; i++) h[++k] = l[i]
                    for (i=1; i<=z; i++) h[++k] = "0"
                    for (i=1; i<=nr; i++) h[++k] = r[i]
                } else { split(best_addr, h, ":") }
                if (h[1] != "") {
                    for (i=1; i<=4; i++) { x=tolower(h[i]); sub(/^0+/, "", x); if (x=="") x="0"; h[i]=x }
                    printf "%s:%s:%s:%s::/64\n", h[1], h[2], h[3], h[4]
                }
            }')
        _pfx_file="/tmp/maxnet_usb_v6_prefix_${_if}"
        _prev_pfx=$(read_sys_val "$_pfx_file" "")
        if [ -n "$_prev_pfx" ]; then
            _prev_pfx=$(printf '%s\n' "$_prev_pfx" | awk '{
                a=$1; sub(/\/.*/, "", a); if (a=="") exit;
                if (index(a, "::") > 0) {
                    split(a, lr, "::"); nl=(lr[1]==""?0:split(lr[1],l,":")); nr=(lr[2]==""?0:split(lr[2],r,":"));
                    z=8-nl-nr; k=0;
                    for(i=1;i<=nl;i++) h[++k]=l[i]; for(i=1;i<=z;i++) h[++k]="0"; for(i=1;i<=nr;i++) h[++k]=r[i];
                } else { split(a, h, ":") }
                if (h[1]!="") {
                    for(i=1;i<=4;i++) { x=tolower(h[i]); sub(/^0+/, "", x); if(x=="") x="0"; h[i]=x }
                    printf "%s:%s:%s:%s::/64\n", h[1], h[2], h[3], h[4]
                }
            }')
        fi
        # Build canonical active /64 prefixes excluding br-lan and lo
        _active_pfxs=$(ip -6 -o addr show scope global 2>/dev/null | awk '
            $2 != "br-lan" && $2 != "lo" && $4 ~ /^[23][0-9a-fA-F:]+/ {
                a=$4; sub(/\/.*/, "", a);
                delete h; delete l; delete r;
                if (index(a, "::") > 0) {
                    split(a, lr, "::");
                    nl=(lr[1]==""?0:split(lr[1],l,":")); nr=(lr[2]==""?0:split(lr[2],r,":"));
                    z=8-nl-nr; k=0;
                    for(i=1;i<=nl;i++) h[++k]=l[i];
                    for(i=1;i<=z;i++) h[++k]="0";
                    for(i=1;i<=nr;i++) h[++k]=r[i];
                } else { split(a, h, ":") }
                if (h[1] != "") {
                    for(i=1;i<=4;i++) { x=tolower(h[i]); sub(/^0+/, "", x); if(x=="") x="0"; h[i]=x }
                    print h[1]":"h[2]":"h[3]":"h[4]":"
                }
            }' | sort -u | tr '\n' '|')
        if [ -n "$_cur_pfx" ] && { [ "$_cur_pfx" != "$_prev_pfx" ] || ! pgrep -x odhcpd >/dev/null 2>&1; }; then
            if [ -n "$_prev_pfx" ] && [ "$_prev_pfx" != "$_cur_pfx" ]; then
                _old_head="${_prev_pfx%%::/64}:"
                case "|${_active_pfxs}" in
                    *"|${_old_head}|"*) ;;
                    *)
                        ip -6 route show dev br-lan proto static 2>/dev/null | awk -v p="$_old_head" '
                            $1 ~ /^[23][0-9a-fA-F:]+(\/128)?$/ && $1 !~ /\/64$/ {
                                a=$1; sub(/\/.*/, "", a);
                                delete h; delete l; delete r;
                                if (index(a, "::") > 0) {
                                    split(a, lr, "::");
                                    nl=(lr[1]==""?0:split(lr[1],l,":")); nr=(lr[2]==""?0:split(lr[2],r,":"));
                                    z=8-nl-nr; k=0;
                                    for(i=1;i<=nl;i++) h[++k]=l[i];
                                    for(i=1;i<=z;i++) h[++k]="0";
                                    for(i=1;i<=nr;i++) h[++k]=r[i];
                                } else { split(a, h, ":") }
                                if (h[1]!="") {
                                    for(i=1;i<=4;i++) { x=tolower(h[i]); sub(/^0+/, "", x); if(x=="") x="0"; h[i]=x }
                                    if (h[1]":"h[2]":"h[3]":"h[4]":" == p) print $1
                                }
                            }' | while read -r _oldr; do
                            ip -6 route del "$_oldr" dev br-lan proto static 2>/dev/null || true
                        done
                        ;;
                esac
            fi
            _sync_ok=0
            (
                if command -v flock >/dev/null 2>&1; then
                    _flk_i=0
                    while ! flock -n 9 2>/dev/null; do
                        _flk_i=$((_flk_i + 1))
                        [ "$_flk_i" -ge 5 ] && exit 1
                        sleep 1
                    done
                fi
                printf '%s\n' "$_cur_pfx" > "$_pfx_file" 2>/dev/null || true
                sysctl -w net.ipv6.conf.br-lan.proxy_ndp=1 >/dev/null 2>&1 || true
                sysctl -w net.ipv6.conf.br-lan.accept_untracked_na=1 >/dev/null 2>&1 || true
                if pgrep -x odhcpd >/dev/null 2>&1; then
                    /etc/init.d/odhcpd reload >/dev/null 2>&1 || /etc/init.d/odhcpd restart >/dev/null 2>&1 || true
                else
                    /etc/init.d/odhcpd restart >/dev/null 2>&1 || true
                fi
            ) 9>/tmp/maxnet_odhcpd_sync.lock && _sync_ok=1
            if [ "$_sync_ok" -eq 1 ]; then
                ip -6 neigh flush dev br-lan nud failed 2>/dev/null || true
                logger -t usb_watchdog "Synced odhcpd IPv6 relay for prefix $_cur_pfx on $_if"
            fi
        fi
        # Always prune stale proto static /128 br-lan routes whose /64 prefix is no longer active on any non-LAN interface
        if [ -n "$_active_pfxs" ]; then
            ip -6 route show dev br-lan proto static 2>/dev/null | awk -v act="|$_active_pfxs" '
                $1 ~ /^[23][0-9a-fA-F:]+(\/128)?$/ && $1 !~ /\/64$/ {
                    a=$1; sub(/\/.*/, "", a);
                    delete h; delete l; delete r;
                    if (index(a, "::") > 0) {
                        split(a, lr, "::");
                        nl=(lr[1]==""?0:split(lr[1],l,":")); nr=(lr[2]==""?0:split(lr[2],r,":"));
                        z=8-nl-nr; k=0;
                        for(i=1;i<=nl;i++) h[++k]=l[i];
                        for(i=1;i<=z;i++) h[++k]="0";
                        for(i=1;i<=nr;i++) h[++k]=r[i];
                    } else { split(a, h, ":") }
                    if (h[1]!="") {
                        for(i=1;i<=4;i++) { x=tolower(h[i]); sub(/^0+/, "", x); if(x=="") x="0"; h[i]=x }
                        pfx=h[1]":"h[2]":"h[3]":"h[4]":"
                        if (index(act, "|" pfx "|") == 0) print $1
                    }
                }
            ' | while read -r _stale_r; do
                ip -6 route del "$_stale_r" dev br-lan proto static 2>/dev/null || true
            done
        fi
    done
}

has_adb_tethered_state() {
    local _ser="${1:-}"
    _ser=$(printf '%s' "$_ser" | tr -cd 'A-Za-z0-9.:_-')
    case "$_ser" in ''|-*|default|unknown) return 1 ;; esac
    timeout 6 adb -s "$_ser" shell "dumpsys tethering 2>/dev/null | head -n 80" 2>/dev/null | grep -qE "(rndis|ncm|usb)[0-9]+ - TetheredState"
}

has_usb_adb_iface() {
    local _d _cls _sub _pro
    for _d in /sys/bus/usb/devices/*/*:*/bInterfaceClass; do
        [ -r "$_d" ] || continue
        IFS= read -r _cls < "$_d" 2>/dev/null || _cls=""
        if [ "$_cls" = "ff" ]; then
            IFS= read -r _sub < "${_d%/*}/bInterfaceSubClass" 2>/dev/null || _sub=""
            if [ "$_sub" = "42" ]; then
                IFS= read -r _pro < "${_d%/*}/bInterfaceProtocol" 2>/dev/null || _pro=""
                [ "$_pro" = "01" ] && return 0
            fi
        fi
    done
    return 1
}

ensure_adb_server_wd() {
    if pidof adb >/dev/null 2>&1 || pgrep -x adb >/dev/null 2>&1; then
        return 0
    fi
    timeout 8 adb start-server >/dev/null 2>&1 || true
}

while true; do
    _loop_int=$(uci -q get usb_wan.global.ping_interval 2>/dev/null || echo 12)
    case "$_loop_int" in ''|*[!0-9]*) _loop_int=12 ;; esac
    [ "$_loop_int" -lt 8 ] && _loop_int=8
    [ "$_loop_int" -gt 60 ] && _loop_int=60
    sleep "$_loop_int" &
    SLEEP_PID=$!
    wait "$SLEEP_PID" 2>/dev/null || true
    SLEEP_PID=""

    _cur_conf_p=$(uci -q get usb_wan.global.tether_proto 2>/dev/null || echo "auto")
    [ -z "$_cur_conf_p" ] && _cur_conf_p="auto"
    _wd_enabled=$(uci -q get usb_wan.global.watchdog 2>/dev/null || echo "1")
    _auto_rec=$(uci -q get usb_wan.global.auto_reconnect 2>/dev/null || echo "1")
    _fail_thresh=$(uci -q get usb_wan.global.fail_threshold 2>/dev/null || echo "2")
    case "$_fail_thresh" in ''|*[!0-9]*) _fail_thresh=2 ;; esac
    [ "$_fail_thresh" -lt 1 ] && _fail_thresh=1
    _v4_tgts=$(uci -q get usb_wan.global.ping_targets_v4 2>/dev/null || uci -q get usb_wan.global.ping_target 2>/dev/null || echo "1.1.1.1 8.8.8.8")
    [ -z "$_v4_tgts" ] && _v4_tgts="1.1.1.1 8.8.8.8"
    _v6_tgts=$(uci -q get usb_wan.global.ping_targets_v6 2>/dev/null || echo "2606:4700:4700::1111 2001:4860:4860::8888")
    [ -z "$_v6_tgts" ] && _v6_tgts="2606:4700:4700::1111 2001:4860:4860::8888"

    # Respect manual USB tethering disable toggle set from Router/ADB controls (keeps ADB online without re-forcing RNDIS)
    if [ -f /etc/maxnet_adb_tether_off ]; then
        FAIL_COUNT=0
        LAST_ERR="tethering manually disabled"
        wd_emit_state "$_cur_conf_p" "usb0" 0 0 0 0
        continue
    fi

    # Respect manual USB Power OFF toggle (VBUS / port disable) so watchdog never fights user power state
    if [ -f /tmp/maxnet_usb_vbus_off ]; then
        FAIL_COUNT=0
        LAST_ERR="usb power disabled"
        wd_emit_state "$_cur_conf_p" "" 0 0 0 0
        continue
    fi

    # If no USB tether interface (usb0..usb5, ncm0, rndis0) and no USB ADB device connected, skip recovery cleanly with 0 forks!
    _has_net_if=0
    _active_ifs=""
    for _cand in usb0 ncm0 rndis0 usb1 usb2 usb3 usb4 usb5; do
        if [ -d "/sys/class/net/$_cand" ]; then
            _has_net_if=1
            _active_ifs="${_active_ifs} ${_cand}"
        fi
    done
    if [ "$_has_net_if" -eq 0 ] && ! has_usb_adb_iface; then
        rm -f /tmp/usb_ncm_checked_* /tmp/.usb_wd_fc_* 2>/dev/null || true
        FAIL_COUNT=0
        LAST_ERR=""
        wd_emit_state "$_cur_conf_p" "" 0 0 0 0
        continue
    fi
    # Clean stale per-interface fail counter files
    for _fcf in /tmp/.usb_wd_fc_*; do
        [ -f "$_fcf" ] || continue
        _fcn="${_fcf#/tmp/.usb_wd_fc_}"
        case " $_active_ifs " in
            *" $_fcn "*) ;;
            *) rm -f "$_fcf" 2>/dev/null || true ;;
        esac
    done
    # On reboot with phone attached via ADB and no tether netif yet, arm immediately instead of waiting fail_threshold ticks
    _eff_fail_thresh="$_fail_thresh"
    [ "$_has_net_if" -eq 0 ] && _eff_fail_thresh=1

    # Keep IPv6 RA / default route alive continuously across carrier/netifd transitions
    ensure_usb_ipv6

    # 1. Check and recover each active USB tether interface independently (never break after usb0!)
    _loop_ifs="${_active_ifs# }"
    [ -z "$_loop_ifs" ] && _loop_ifs="usb0"
    _any_emitted=0
    _first_ok_if=""; _first_ok_v6=0
    for TETH_IF in $_loop_ifs; do
        TETH_SEC="wan_usb"
        command -v usb_tether_iface_section >/dev/null 2>&1 && TETH_SEC=$(usb_tether_iface_section "$TETH_IF")
        _fc_file="/tmp/.usb_wd_fc_${TETH_IF}"
        FAIL_COUNT=$(read_sys_val "$_fc_file" "0")
        case "$FAIL_COUNT" in ''|*[!0-9]*) FAIL_COUNT=0 ;; esac

        V4_UP=0
        V6_UP=0
        HAS_USB_V4=0
        GW=""
        GW_OK=0
        if [ -d "/sys/class/net/$TETH_IF" ]; then
            if [ -n "$(ip -4 -o addr show dev "$TETH_IF" 2>/dev/null)" ]; then
                HAS_USB_V4=1
                GW=$(get_teth_gw "$TETH_IF")
                wd_probe_usb_v4 "$TETH_IF" "$_v4_tgts" && V4_UP=1
            fi
            wd_probe_usb_v6 "$TETH_IF" "$_v6_tgts" && V6_UP=1
            [ "$HAS_USB_V4" -eq 1 ] && [ "$V4_UP" -eq 0 ] && [ -n "$GW" ] && ping -c 1 -W 2 -I "$TETH_IF" -- "$GW" >/dev/null 2>&1 && GW_OK=1
            track_tether_usb_dev "$TETH_IF"
        fi

        _need_proto_sync=0
        _cur_usb_drv=""
        [ -L "/sys/class/net/$TETH_IF/device/driver" ] && _cur_usb_drv=$(basename "$(readlink "/sys/class/net/$TETH_IF/device/driver" 2>/dev/null)" 2>/dev/null)
        _cur_usb_ser=$(cat "/sys/class/net/$TETH_IF/device/../serial" 2>/dev/null | tr -cd 'A-Za-z0-9.:_-')
        case "$_cur_usb_ser" in ''|-*) _cur_usb_ser="default" ;; esac
        if [ "$_cur_usb_drv" = "cdc_ncm" ] && [ -f "/tmp/usb_ncm_sam_capable_${_cur_usb_ser}" ] && [ "$(read_sys_val "/tmp/usb_ncm_sam_capable_${_cur_usb_ser}" 0)" = "1" ]; then
            ACTIVE_PROFILE="samsung_force"
        elif [ "$_cur_usb_drv" = "cdc_ncm" ]; then
            ACTIVE_PROFILE="native"
        else
            ACTIVE_PROFILE="none"
        fi
        if [ "$_cur_conf_p" = "rndis" ] && [ "$_cur_usb_drv" = "cdc_ncm" ]; then
            _need_proto_sync=1
        elif { [ "$_cur_conf_p" = "ncm" ] || [ "$_cur_conf_p" = "auto" ]; } && [ "$_cur_usb_drv" = "rndis_host" ] && \
             [ ! -f "/tmp/usb_ncm_unsupported_${_cur_usb_ser}" ] && [ ! -f "/tmp/usb_ncm_checked_${_cur_usb_ser}" ] && has_usb_adb_iface; then
            _need_proto_sync=1
        fi

        if [ "$_wd_enabled" = "0" ] || [ "$_auto_rec" = "0" ]; then
            [ "$V4_UP" -eq 1 ] && FAIL_COUNT=0 || FAIL_COUNT=$((FAIL_COUNT + 1))
            printf '%s\n' "$FAIL_COUNT" > "$_fc_file" 2>/dev/null || true
            wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 "$V4_UP" "$V6_UP" "$GW_OK"
            _any_emitted=1
            continue
        fi

        if [ "$V4_UP" -eq 1 ] && [ "$_need_proto_sync" -eq 0 ]; then
            FAIL_COUNT=0
            printf '0\n' > "$_fc_file" 2>/dev/null || true
            LAST_ERR=""
            [ -z "$_first_ok_if" ] && { _first_ok_if="$TETH_IF"; _first_ok_v6="$V6_UP"; }
            continue
        fi

        # 2. Check if local phone gateway is alive across all tables / netifd status
        if [ "$_need_proto_sync" -eq 0 ] && [ "$GW_OK" -eq 1 ]; then
            # USB link to phone is healthy; cellular uplink temporarily degraded
            FAIL_COUNT=0
            printf '0\n' > "$_fc_file" 2>/dev/null || true
            LAST_ERR="cellular uplink unreachable (usb gateway ok)"
            wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 "$V4_UP" "$V6_UP" 1
            _any_emitted=1
            continue
        fi

        # Pure IPv6-only tether (no IPv4 assigned on USB) is healthy if IPv6 internet responds
        if [ "$_need_proto_sync" -eq 0 ] && [ "$HAS_USB_V4" -eq 0 ] && [ "$V6_UP" -eq 1 ]; then
            FAIL_COUNT=0
            printf '0\n' > "$_fc_file" 2>/dev/null || true
            LAST_ERR=""
            wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 0 1 1
            _any_emitted=1
            continue
        fi

        if [ "$V4_UP" -eq 0 ]; then
            FAIL_COUNT=$((FAIL_COUNT + 1))
            printf '%s\n' "$FAIL_COUNT" > "$_fc_file" 2>/dev/null || true
            if [ "$HAS_USB_V4" -eq 1 ] && [ "$V6_UP" -eq 1 ]; then
                LAST_ERR="IPv4 internet failed while IPv6 alive (gw=${GW:-none})"
                if [ "$FAIL_COUNT" -le 3 ] || [ $((FAIL_COUNT % 20)) -eq 0 ]; then
                    logger -t usb_watchdog "IPv4 gateway/internet failed on $TETH_IF while IPv6 alive (gw=${GW:-none}, fail count: $FAIL_COUNT)"
                fi
            else
                LAST_ERR="Gateway and internet probe failed (${_fail_thresh} threshold, count=$FAIL_COUNT)"
                if [ "$FAIL_COUNT" -le 3 ] || [ $((FAIL_COUNT % 20)) -eq 0 ]; then
                    logger -t usb_watchdog "Gateway/Internet ping failed on $TETH_IF (fail count: $FAIL_COUNT)"
                fi
            fi
        fi
        wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 "$V4_UP" "$V6_UP" "$GW_OK"
        _any_emitted=1

        if [ "$LOOP_GUARD_ACTIVE" -eq 1 ] && [ "$_need_proto_sync" -eq 0 ]; then
            logger -t usb_watchdog "Loop guard active (>3 recoveries in 180s); cooling down 45s before next recovery."
            LAST_ERR="recovery loop guard cooldown"
            wd_emit_state "$_cur_conf_p" "$TETH_IF" 0 "$V4_UP" "$V6_UP" "$GW_OK"
            sleep 45 &
            wait $! 2>/dev/null || true
            continue
        fi

        # Require configurable consecutive failures before taking recovery actions (or immediate 1-time protocol sync / missing netif)
        if [ "$FAIL_COUNT" -ge "$_eff_fail_thresh" ] || [ "$_need_proto_sync" -eq 1 ]; then
            if [ "$_need_proto_sync" -eq 0 ]; then
                if [ "$FAIL_COUNT" -eq "$_eff_fail_thresh" ] || [ $((FAIL_COUNT % 20)) -eq 0 ]; then
                    logger -t usb_watchdog "Link $TETH_IF ($TETH_SEC) genuinely down (fail count: $FAIL_COUNT), initiating recovery..."
                fi
            fi

            # Detect wedged USB3 rndis_host / cdc_ncm TX watchdog stall or frozen RX before retrying DHCP
            USB_BUS_NODE=$(get_usb_bus_node "$TETH_IF" 2>/dev/null || true)
            TETH_GW=$(get_teth_gw "$TETH_IF")
            TETH_HAS_IP=$(ip -4 -o addr show dev "$TETH_IF" 2>/dev/null | awk 'NR==1{print $4}')
            TETH_CARRIER=$(read_sys_val "/sys/class/net/$TETH_IF/carrier" "0")

            if [ "$_need_proto_sync" -eq 0 ] && [ -n "$USB_BUS_NODE" ] && [ -f "$USB_BUS_NODE/authorized" ]; then
                UP_SEC_NOW=$(awk '{print int($1)}' /proc/uptime 2>/dev/null || echo 999)
                _cur_bus=$(basename "$USB_BUS_NODE")
                [ -z "$_cur_bus" ] && _cur_bus="$LAST_TETHER_BUS"
                _bus_re=""
                if [ -n "$_cur_bus" ] && printf '%s' "$_cur_bus" | grep -Eq '^[0-9]+-[0-9.]+$'; then
                    _bus_esc=$(printf '%s' "$_cur_bus" | sed 's/\./\\./g')
                    _bus_re="|usb ${_bus_esc}:.*(ERROR|timed out)"
                fi
                LAST_WDOG_ERR=$(dmesg 2>/dev/null | tail -n 200 | grep -E "${TETH_IF}: NETDEV WATCHDOG: transmit queue${_bus_re}|xhci-hcd.*(host controller not responding|died)" | tail -n 1)
                PREV_WDOG_ERR=$(read_sys_val "/tmp/maxnet_usb_wd_last_err" "")
                WDOG_STALLED=0
                if [ -n "$LAST_WDOG_ERR" ] && [ "$LAST_WDOG_ERR" != "$PREV_WDOG_ERR" ]; then
                    WDOG_STALLED=1
                fi
                # Require FAIL_COUNT>=4 (and avoid power-cycling USB3 896mA rail during boot grace or while IPv6 is alive unless FAIL_COUNT>=6)
                _allow_soft_stall=0
                if [ "${UP_SEC_NOW:-0}" -ge 90 ] && [ "$FAIL_COUNT" -ge 4 ]; then
                    if [ "${V6_UP:-0}" -eq 0 ] || [ "$FAIL_COUNT" -ge 6 ]; then
                        _allow_soft_stall=1
                    fi
                fi
                if [ "$WDOG_STALLED" -eq 0 ] && [ "$_allow_soft_stall" -eq 1 ] && [ "$TETH_CARRIER" = "1" ] && { [ -z "$TETH_GW" ] || ! ping -c 2 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; }; then
                    RX_BEFORE=$(read_sys_val "/sys/class/net/$TETH_IF/statistics/rx_packets" "0")
                    TX_BEFORE=$(read_sys_val "/sys/class/net/$TETH_IF/statistics/tx_packets" "0")
                    [ -n "$TETH_GW" ] && ping -c 1 -W 1 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1 || true
                    sleep 1
                    RX_AFTER=$(read_sys_val "/sys/class/net/$TETH_IF/statistics/rx_packets" "0")
                    TX_AFTER=$(read_sys_val "/sys/class/net/$TETH_IF/statistics/tx_packets" "0")
                    NOW_AUTH=$(date +%s 2>/dev/null || echo 0)
                    if [ $((NOW_AUTH - LAST_AUTH_BOUNCE)) -ge 300 ]; then
                        if [ "${RX_AFTER:-0}" -le "${RX_BEFORE:-0}" ]; then
                            if [ "${TX_AFTER:-0}" -gt "${TX_BEFORE:-0}" ] && [ "${RX_AFTER:-0}" = "${RX_BEFORE:-0}" ]; then
                                WDOG_STALLED=1
                            elif [ -n "$TETH_HAS_IP" ] && [ -n "$TETH_GW" ] && ! ping -c 3 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; then
                                WDOG_STALLED=1
                            fi
                        elif [ "$FAIL_COUNT" -ge 6 ] && [ -n "$TETH_HAS_IP" ] && [ -n "$TETH_GW" ] && ! ping -c 3 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; then
                            # IPv6 background packets must NOT mask a dead IPv4 gateway indefinitely
                            WDOG_STALLED=1
                        fi
                    fi
                fi
                if [ "$WDOG_STALLED" -eq 1 ]; then
                    NOW_AUTH=$(date +%s 2>/dev/null || echo 0)
                    if [ $((NOW_AUTH - LAST_AUTH_BOUNCE)) -ge 300 ]; then
                        if [ -z "$TETH_GW" ] || ! ping -c 2 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; then
                            [ -n "$LAST_WDOG_ERR" ] && printf '%s\n' "$LAST_WDOG_ERR" > /tmp/maxnet_usb_wd_last_err 2>/dev/null || true
                            LAST_AUTH_BOUNCE="$NOW_AUTH"
                            # Prevent Android HAL/BPF tether offload from wedging IPv4 forwarding on Samsung/Android phones
                            _off_ser=$(get_adb_ser_for_if "$TETH_IF" "" || true)
                            if [ -n "$_off_ser" ]; then
                                _off_val=$(timeout 3 adb -s "$_off_ser" shell settings get global tether_offload_disabled 2>/dev/null | tr -d '\r\n ')
                                if [ "$_off_val" != "1" ]; then
                                    logger -t usb_watchdog "Disabling Android tether_offload on $_off_ser to prevent IPv4 BPF wedge"
                                    timeout 4 adb -s "$_off_ser" shell settings put global tether_offload_disabled 1 >/dev/null 2>&1 || true
                                fi
                            fi
                            logger -t usb_watchdog "Detected wedged USB tether/netd path on $TETH_IF; power-cycling USB endpoint authorization..."
                            echo 0 > "$USB_BUS_NODE/authorized" 2>/dev/null
                            sleep 2
                            echo 1 > "$USB_BUS_NODE/authorized" 2>/dev/null
                            sleep 6
                            _rec_ser=$(get_adb_ser_for_if "$TETH_IF" "" || true)
                            if [ -n "$_rec_ser" ]; then
                                timeout 6 adb -s "$_rec_ser" wait-for-device >/dev/null 2>&1 || true
                                if [ ! -d "/sys/class/net/$TETH_IF" ]; then
                                    _rec_proto=$(uci -q get usb_wan.global.tether_proto || echo "auto")
                                    _rec_fn="rndis"
                                    if [ "$_rec_proto" != "rndis" ] && [ ! -f "/tmp/usb_ncm_unsupported_${_rec_ser}" ] && [ -f "/tmp/usb_ncm_forced_${_rec_ser}" ]; then
                                        _rec_fn="ncm"
                                    fi
                                    timeout 5 adb -s "$_rec_ser" shell svc usb setFunctions "$_rec_fn" >/dev/null 2>&1 || true
                                    sleep 4
                                fi
                            fi
                            ifup "$TETH_SEC" 2>/dev/null || true
                            [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 2>/dev/null || true
                            sleep 8
                            wd_record_recovery "reinit_usb" "wedged USB endpoint re-authorization"
                            if wd_probe_usb_v4 "$TETH_IF" "$_v4_tgts"; then
                                logger -t usb_watchdog "Recovered from wedged USB tether via endpoint re-authorization"
                                LAST_ERR=""
                                FAIL_COUNT=0
                                printf '0\n' > "$_fc_file" 2>/dev/null || true
                                wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 1 "$V6_UP" 1
                                continue
                            elif command -v usb_tether_rollback_to_rndis >/dev/null 2>&1; then
                                _rb_ser=$(get_adb_ser_for_if "$TETH_IF" "" || true)
                                if [ -n "$_rb_ser" ] && [ -f "/tmp/usb_ncm_forced_${_rb_ser}" ]; then
                                    _rb_st=$(timeout 3 adb -s "$_rb_ser" shell getprop sys.usb.state 2>/dev/null | tr -d '\r\n ')
                                    logger -t usb_watchdog "Forced CDC-NCM failed post-bounce connectivity on $_rb_ser; rolling back safely to RNDIS"
                                    wd_record_recovery "rollback_rndis" "CDC-NCM post-bounce check failed"
                                    usb_tether_rollback_to_rndis "$_rb_ser" "$_rb_st" 2>/dev/null || true
                                fi
                            fi
                        fi
                    fi
                fi
            fi

            # Only renew DHCP if interface has carrier; avoid killing an active udhcpc or tearing down a reachable gateway
            if [ "$_need_proto_sync" -eq 0 ] && [ -d "/sys/class/net/$TETH_IF" ]; then
                ethtool -K "$TETH_IF" rx-gro-list off rx-udp-gro-forwarding off gro on gso on 2>/dev/null || true
                ip link set dev "$TETH_IF" txqueuelen 1000 2>/dev/null || true
                if [ "$TETH_CARRIER" = "1" ] && [ -n "$TETH_HAS_IP" ] && [ -n "$TETH_GW" ]; then
                    if ping -c 1 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; then
                        logger -t usb_watchdog "$TETH_IF carrier, IP $TETH_HAS_IP, and gw $TETH_GW reachable; skipping destructive $TETH_SEC teardown."
                        FAIL_COUNT=0
                        printf '0\n' > "$_fc_file" 2>/dev/null || true
                        wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 "$V4_UP" "$V6_UP" 1
                        continue
                    elif [ "$FAIL_COUNT" -ge 2 ] && [ "$FAIL_COUNT" -le 5 ]; then
                        # Non-destructive ARP flush + DHCP renew before escalating to USB endpoint reset on FAIL_COUNT>=6
                        wd_record_recovery "renew_dhcp" "non-destructive ARP refresh & DHCP renewal"
                        ip -4 neigh flush dev "$TETH_IF" 2>/dev/null || true
                        _dhcp_pid=$(pgrep -f "udhcpc.*-i $TETH_IF" 2>/dev/null | head -n 1)
                        [ -n "$_dhcp_pid" ] && kill -USR1 "$_dhcp_pid" 2>/dev/null || true
                        sleep 3
                    fi
                elif [ "$TETH_CARRIER" = "1" ]; then
                    # Wait cleanly if attached phone just booted (<50s) so CarrierConfig/EntitlementManager finishes before cycling RNDIS
                    _ph_ser=$(get_adb_ser_for_if "$TETH_IF" "" || true)
                    if [ -n "$_ph_ser" ]; then
                        _ph_up=$(timeout 2 adb -s "$_ph_ser" shell 'awk "{print int(\$1)}" /proc/uptime 2>/dev/null' 2>/dev/null | tr -cd '0-9')
                        if [ -n "$_ph_up" ] && [ "$_ph_up" -lt 50 ] 2>/dev/null; then
                            logger -t usb_watchdog "Phone $_ph_ser booted ${_ph_up}s ago; waiting for carrier provisioning before tether recovery..."
                            sleep 8
                            continue
                        fi
                    fi
                    if pgrep -f "udhcpc.*-i $TETH_IF" >/dev/null 2>&1 && [ -z "$TETH_HAS_IP" ]; then
                        logger -t usb_watchdog "Waiting 8s for active udhcpc DHCP lease on $TETH_IF..."
                        sleep 8
                    else
                        wd_record_recovery "restart_iface" "missing DHCP lease on $TETH_IF"
                        ifup "$TETH_SEC"
                        sleep 10
                    fi
                    if wd_probe_usb_v4 "$TETH_IF" "$_v4_tgts"; then
                        logger -t usb_watchdog "Recovered via DHCP on $TETH_SEC"
                        LAST_ERR=""
                        FAIL_COUNT=0
                        printf '0\n' > "$_fc_file" 2>/dev/null || true
                        wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 1 "$V6_UP" 1
                        continue
                    fi
                fi
            fi

            # Check phone status via ADB (head -n 80 completes in <0.2s without OffloadController log tail stalls)
            ensure_adb_server_wd
            _adb_list=$(timeout 4 adb devices 2>/dev/null || true)
            ADB_SER=$(get_adb_ser_for_if "$TETH_IF" "$_adb_list" || true)
            if [ -n "$ADB_SER" ]; then
                USB_STATE=$(timeout 3 adb -s "$ADB_SER" shell getprop sys.usb.state 2>/dev/null | tr -d '\r\n ')
                TETH_DUMP=$(timeout 6 adb -s "$ADB_SER" shell "dumpsys tethering 2>/dev/null | head -n 80" 2>/dev/null)
                CONF_PROTO=$(uci -q get usb_wan.global.tether_proto || echo "auto")
                [ -z "$CONF_PROTO" ] && CONF_PROTO="auto"
                TARGET_PROTO="rndis"
                NCM_PROFILE="none"
                if command -v usb_tether_detect_adb_profile >/dev/null 2>&1; then
                    usb_tether_detect_adb_profile "$ADB_SER" "$TETH_DUMP" "$CONF_PROTO"
                    TARGET_PROTO="$_UT_TARGET_PROTO"
                    NCM_PROFILE="$_UT_NCM_PROFILE"
                    touch "/tmp/usb_ncm_checked_${ADB_SER}" 2>/dev/null || true
                elif [ "$CONF_PROTO" = "ncm" ] || [ "$CONF_PROTO" = "auto" ]; then
                    if [ ! -f "/tmp/usb_ncm_unsupported_${ADB_SER}" ] && echo "$TETH_DUMP" | grep -qE "tetherableNcmRegexs:[[:space:]]*\[[^]]+\]"; then
                        TARGET_PROTO="ncm"
                        NCM_PROFILE="native"
                    fi
                fi
                TETH_ACTIVE=0
                echo "$TETH_DUMP" | grep -qE "(rndis|ncm|usb)[0-9]+ - TetheredState" && TETH_ACTIVE=1
                logger -t usb_watchdog "Phone ADB detected ($ADB_SER). sys.usb.state=$USB_STATE tethered=$TETH_ACTIVE target=$TARGET_PROTO profile=$NCM_PROFILE"

                # Verify whether main or netd rule tables hold an IPv4 route for active rndis/ncm/usb while gateway is unreachable
                TETH_NETD_WEDGED=0
                if [ "$TETH_ACTIVE" -eq 1 ] && [ "$_need_proto_sync" -eq 0 ]; then
                    _ph_if=$(printf '%s\n' "$TETH_DUMP" | awk '/(rndis|ncm|usb)[0-9]+ - TetheredState/ { for(i=1;i<=NF;i++) if ($i ~ /^(rndis|ncm|usb)[0-9]+$/) { print $i; exit } }')
                    case "$_ph_if" in
                        rndis[0-9]|rndis[0-9][0-9]|ncm[0-9]|ncm[0-9][0-9]|usb[0-9]|usb[0-9][0-9]) ;;
                        *) _ph_if="" ;;
                    esac
                    if [ -n "$_ph_if" ]; then
                        _has_tbl_raw=$(timeout 4 adb -s "$ADB_SER" shell "
                            ip -4 route show table main 2>/dev/null | grep -q \"dev $_ph_if\" && { echo YES; exit 0; }
                            for _t in \$(ip -4 rule 2>/dev/null | awk -v ifc=\"$_ph_if\" '(\$0 ~ \"oif \" ifc || \$0 ~ /fwmark 0x0\/0x10000 lookup/) {for(i=1;i<=NF;i++) if(\$i==\"lookup\" && \$(i+1) ~ /^1[0-9]{3}$/) print \$(i+1)}' | sort -u); do
                                ip -4 route show table \"\$_t\" 2>/dev/null | grep -q \"dev $_ph_if\" && { echo YES; exit 0; }
                            done
                            echo NO
                        " 2>/dev/null)
                        _tbl_rc=$?
                        _has_tbl_route=$(printf '%s' "$_has_tbl_raw" | tr -d '\r\n ')
                        if [ "$_tbl_rc" -eq 0 ] && [ "$_has_tbl_route" = "NO" ] && { [ -z "$TETH_GW" ] || ! ping -c 1 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; }; then
                            TETH_NETD_WEDGED=1
                            _now_nw=$(date +%s 2>/dev/null || echo 0)
                            if [ $((_now_nw - LAST_NETD_WARN)) -ge 300 ]; then
                                LAST_NETD_WARN="$_now_nw"
                                logger -t usb_watchdog "CRITICAL: Phone $ADB_SER netd route table for $_ph_if is empty while gw=${TETH_GW:-none} is unreachable."
                            fi
                        fi
                    fi
                fi

                # Use single function token (Android svc usb accepts 'ncm'/'rndis'/'' and UsbHandlerLegacy preserves ',adb')
                FUNC_SET="$TARGET_PROTO"

                case "$USB_STATE" in
                    *rndis*|*ncm*)
                        if [ "$TETH_NETD_WEDGED" -eq 1 ]; then
                            # Allow escalation to authorized cycle at FAIL_COUNT>=3; skip redundant setFunctions churn here
                            sleep 5
                        elif [ "$TETH_ACTIVE" -eq 1 ] && [ "$(cat /sys/class/net/$TETH_IF/carrier 2>/dev/null || echo 0)" = "1" ]; then
                            if [ "$TARGET_PROTO" = "rndis" ] && echo "$USB_STATE" | grep -q "ncm"; then
                                logger -t usb_watchdog "Switching USB tether from CDC-NCM to RNDIS per configuration..."
                                wd_record_recovery "proto_rndis" "switching protocol to RNDIS"
                                usb_tether_clear_forced_ncm "$ADB_SER" 2>/dev/null || true
                                timeout 4 adb -s "$ADB_SER" shell 'svc usb setFunctions ""' 2>/dev/null || true
                                sleep 3
                                timeout 6 adb -s "$ADB_SER" wait-for-device >/dev/null 2>&1 || true
                                timeout 4 adb -s "$ADB_SER" shell svc usb setFunctions rndis 2>/dev/null || true
                                sleep 5
                                ifup "$TETH_SEC" 2>/dev/null || true
                                [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 2>/dev/null || true
                                sleep 4
                            elif [ "$TARGET_PROTO" = "ncm" ] && ! echo "$USB_STATE" | grep -q "ncm"; then
                                logger -t usb_watchdog "Upgrading active USB 3.0 tether from RNDIS to high-speed CDC-NCM (profile=$NCM_PROFILE)..."
                                wd_record_recovery "proto_ncm" "upgrading protocol to CDC-NCM ($NCM_PROFILE)"
                                usb_tether_prepare_android_ncm "$ADB_SER" "$NCM_PROFILE" 2>/dev/null || true
                                timeout 4 adb -s "$ADB_SER" shell 'svc usb setFunctions ""' 2>/dev/null || true
                                sleep 3
                                timeout 6 adb -s "$ADB_SER" wait-for-device >/dev/null 2>&1 || true
                                timeout 4 adb -s "$ADB_SER" shell svc usb setFunctions ncm 2>/dev/null || true
                                sleep 5
                                if ! usb_tether_verify_host_ncm "$ADB_SER" || [ "$(cat /sys/class/net/$TETH_IF/carrier 2>/dev/null || echo 0)" != "1" ]; then
                                    logger -t usb_watchdog "CDC-NCM failed host descriptor/carrier verification on $ADB_SER; rolling back to SuperSpeed RNDIS"
                                    wd_record_recovery "rollback_rndis" "CDC-NCM failed descriptor or carrier verification"
                                    usb_tether_rollback_to_rndis "$ADB_SER" "$USB_STATE" 2>/dev/null || true
                                    sleep 5
                                fi
                                ifup "$TETH_SEC" 2>/dev/null || true
                                [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 2>/dev/null || true
                                sleep 4
                            fi
                            if ! ip -4 -o addr show dev "$TETH_IF" >/dev/null 2>&1 || [ -z "$(ip -4 -o addr show dev "$TETH_IF" 2>/dev/null)" ]; then
                                ifup "$TETH_SEC"
                                [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 2>/dev/null || true
                                sleep 10
                            fi
                        elif [ "$TETH_ACTIVE" -eq 1 ] || { [ "$(cat /sys/class/net/$TETH_IF/carrier 2>/dev/null || echo 0)" = "1" ] && [ -n "$TETH_GW" ] && ping -c 1 -W 2 -I "$TETH_IF" -- "$TETH_GW" >/dev/null 2>&1; }; then
                            # Android reports TetheredState active (or gateway responds); renew DHCP instead of ripping active tether away
                            ifup "$TETH_SEC" >/dev/null 2>&1 || true
                            [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 >/dev/null 2>&1 || true
                            sleep 8
                        else
                            _now_rec=$(date +%s 2>/dev/null || echo 0)
                            if [ $((_now_rec - LAST_TETH_RECOVERY)) -lt 60 ]; then
                                sleep 6
                                continue
                            fi
                            LAST_TETH_RECOVERY="$_now_rec"
                            wd_record_recovery "adb_recover" "re-arming $FUNC_SET without TetheredState"
                            logger -t usb_watchdog "USB function $USB_STATE active without TetheredState/carrier; cleanly re-arming $FUNC_SET (profile=$NCM_PROFILE)..."
                            ifdown "$TETH_SEC" >/dev/null 2>&1 || true
                            # Do not silently alter phone power settings unless user explicitly opted in
                            if [ "$(uci -q get usb_wan.global.force_phone_stayon 2>/dev/null || echo 0)" = "1" ]; then
                                timeout 4 adb -s "$ADB_SER" shell svc power stayon true 2>/dev/null || true
                                timeout 4 adb -s "$ADB_SER" shell settings put global stay_on_while_plugged_in 7 2>/dev/null || true
                            fi
                            timeout 4 adb -s "$ADB_SER" shell settings put global tether_offload_disabled 0 2>/dev/null || true
                            [ "$TARGET_PROTO" = "ncm" ] && usb_tether_prepare_android_ncm "$ADB_SER" "$NCM_PROFILE" 2>/dev/null || true
                            [ "$TARGET_PROTO" = "rndis" ] && usb_tether_clear_forced_ncm "$ADB_SER" 2>/dev/null || true
                            # Two separate adb calls because resetting USB gadget kills single chained shell mid-command
                            timeout 4 adb -s "$ADB_SER" shell 'svc usb setFunctions ""' >/dev/null 2>&1 || true
                            sleep 4
                            timeout 6 adb -s "$ADB_SER" wait-for-device >/dev/null 2>&1 || true
                            timeout 4 adb -s "$ADB_SER" shell svc usb setFunctions "$FUNC_SET" >/dev/null 2>&1 || true
                            sleep 5
                            if ! has_adb_tethered_state "$ADB_SER"; then
                                _allow_ui_tap=$(uci -q get usb_wan.global.allow_ui_tap 2>/dev/null || echo "0")
                                if [ "$_allow_ui_tap" = "1" ]; then
                                    timeout 8 adb -s "$ADB_SER" shell "input keyevent 224; am start -a android.settings.TETHER_SETTINGS; sleep 2; input tap 931 873; sleep 1" >/dev/null 2>&1
                                    if ! has_adb_tethered_state "$ADB_SER"; then
                                        timeout 4 adb -s "$ADB_SER" shell "input tap 540 873" >/dev/null 2>&1
                                    fi
                                    sleep 4
                                else
                                    logger -t usb_watchdog "Skipping blind hardcoded UI tap on $ADB_SER (set usb_wan.global.allow_ui_tap=1 to enable)"
                                fi
                            fi
                            if [ "$TARGET_PROTO" = "ncm" ] && { ! usb_tether_verify_host_ncm "$ADB_SER" || [ "$(cat /sys/class/net/$TETH_IF/carrier 2>/dev/null || echo 0)" != "1" ]; }; then
                                logger -t usb_watchdog "CDC-NCM did not establish valid NCM interface/carrier on $ADB_SER; rolling back to SuperSpeed RNDIS"
                                usb_tether_rollback_to_rndis "$ADB_SER" "$USB_STATE" 2>/dev/null || true
                                sleep 5
                            fi
                            ifup "$TETH_SEC"
                            [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 2>/dev/null || true
                            sleep 10
                        fi
                        ;;
                    *)
                        _now_rec=$(date +%s 2>/dev/null || echo 0)
                        if [ $((_now_rec - LAST_TETH_RECOVERY)) -lt 60 ]; then
                            FAIL_COUNT=0
                            printf '0\n' > "$_fc_file" 2>/dev/null || true
                            sleep 10
                            continue
                        fi
                        LAST_TETH_RECOVERY="$_now_rec"
                        wd_record_recovery "restart_tether" "restarting USB tethering ($FUNC_SET)"
                        logger -t usb_watchdog "No tethering USB function active ($USB_STATE); starting $FUNC_SET (profile=$NCM_PROFILE)..."
                        # Do not silently alter phone power settings unless user explicitly opted in
                        if [ "$(uci -q get usb_wan.global.force_phone_stayon 2>/dev/null || echo 0)" = "1" ]; then
                            timeout 4 adb -s "$ADB_SER" shell svc power stayon true 2>/dev/null || true
                            timeout 4 adb -s "$ADB_SER" shell settings put global stay_on_while_plugged_in 7 2>/dev/null || true
                            timeout 4 adb -s "$ADB_SER" shell dumpsys deviceidle disable 2>/dev/null || true
                        fi
                        timeout 4 adb -s "$ADB_SER" shell settings put global tether_offload_disabled 0 2>/dev/null || true
                        [ "$TARGET_PROTO" = "ncm" ] && usb_tether_prepare_android_ncm "$ADB_SER" "$NCM_PROFILE" 2>/dev/null || true
                        [ "$TARGET_PROTO" = "rndis" ] && usb_tether_clear_forced_ncm "$ADB_SER" 2>/dev/null || true
                        timeout 4 adb -s "$ADB_SER" shell "svc usb setFunctions $FUNC_SET" >/dev/null 2>&1
                        sleep 5
                        if ! has_adb_tethered_state "$ADB_SER"; then
                            _allow_ui_tap=$(uci -q get usb_wan.global.allow_ui_tap 2>/dev/null || echo "0")
                            if [ "$_allow_ui_tap" = "1" ]; then
                                timeout 8 adb -s "$ADB_SER" shell "am force-stop com.android.settings; input keyevent 224; am start -a android.settings.TETHER_SETTINGS; sleep 2; input tap 931 873; sleep 1" >/dev/null 2>&1
                                if ! has_adb_tethered_state "$ADB_SER"; then
                                    timeout 4 adb -s "$ADB_SER" shell "input tap 540 873" >/dev/null 2>&1
                                fi
                                sleep 4
                            else
                                logger -t usb_watchdog "Skipping blind hardcoded UI tap on $ADB_SER (set usb_wan.global.allow_ui_tap=1 to enable)"
                            fi
                        fi
                        if [ "$TARGET_PROTO" = "ncm" ] && { ! usb_tether_verify_host_ncm "$ADB_SER" || [ "$(cat /sys/class/net/$TETH_IF/carrier 2>/dev/null || echo 0)" != "1" ]; }; then
                            logger -t usb_watchdog "CDC-NCM startup failed descriptor/carrier check on $ADB_SER; rolling back to SuperSpeed RNDIS"
                            usb_tether_rollback_to_rndis "$ADB_SER" "$USB_STATE" 2>/dev/null || true
                            sleep 5
                        fi
                        ifup "$TETH_SEC"
                        [ "$TETH_SEC" = "wan_usb" ] && ifup wan_usb6 2>/dev/null || true
                        sleep 10
                        ;;
                esac
            fi

            # If still down after soft recovery, perform USB bus rebind ONLY if no interface exists (usb0..usb5, ncm0, rndis0) AND NO ADB handset is physically attached
            HAS_ANY_DEV=$(printf '%s\n' "$_adb_list" | tail -n +2 | grep -v '^$' | wc -l)
            _any_teth_if=0
            for _cif in usb0 usb1 usb2 usb3 usb4 usb5 ncm0 rndis0; do
                if [ -d "/sys/class/net/$_cif" ]; then _any_teth_if=1; break; fi
            done
            if [ "$_any_teth_if" -eq 0 ] && [ "$HAS_ANY_DEV" -eq 0 ]; then
                wd_record_recovery "reinit_usb" "USB bus rebind after interface loss"
                logger -t usb_watchdog "No USB tethering interface and no ADB device detected. Attempting USB bus recovery..."
                for usbdev in /sys/bus/usb/drivers/usb/*-*; do
                    [ -d "$usbdev" ] || continue
                    dname=$(basename "$usbdev")
                    # Strictly restrict USB bus rebind to tracked Android/tethering devices.
                    # Never unbind hubs (09), storage (08), HID (03), audio (01), printer (07), smartcard (0b), video (0e), BT (e0/01/01), or serial/Wi-Fi/Ethernet dongles.
                    is_excluded=0
                    is_tracked_tether=0
                    [ "$(read_sys_val "$usbdev/bDeviceClass" "")" = "09" ] && is_excluded=1
                    _dev_vid=$(read_sys_val "$usbdev/idVendor" "")
                    _dev_pid=$(read_sys_val "$usbdev/idProduct" "")
                    _dev_vp=""
                    [ -n "$_dev_vid" ] && [ -n "$_dev_pid" ] && _dev_vp="${_dev_vid}:${_dev_pid}"
                    _dev_id_str="$(read_sys_val "$usbdev/manufacturer" "") $(read_sys_val "$usbdev/product" "")"
                    _is_android_str=0
                    case "$_dev_id_str" in
                        *[Aa]ndroid*|*[Ss][Aa][Mm][Ss][Uu][Nn][Gg]*|*[Pp]ixel*|*[Xx]iaomi*|*[Rr]edmi*|*POCO*|*[Oo]ne[Pp]lus*|*OPPO*|*[Vv]ivo*|*[Rr]ealme*|*[Mm]otorola*|*[Hh]uawei*|*[Hh]onor*|*[Tt]ether*|*RNDIS*|*NCM*)
                            _is_android_str=1
                            ;;
                    esac
                    if [ -n "$LAST_TETHER_BUS" ] && [ "$dname" = "$LAST_TETHER_BUS" ]; then
                        is_tracked_tether=1
                    elif [ -n "$LAST_TETHER_VIDPID" ] && [ "$LAST_TETHER_VIDPID" != "0000:0000" ] && [ "$_dev_vp" = "$LAST_TETHER_VIDPID" ]; then
                        is_tracked_tether=1
                    fi
                    for _ifc in "$usbdev"/$dname:*; do
                        [ -d "$_ifc" ] || continue
                        _ic=$(read_sys_val "$_ifc/bInterfaceClass" "")
                        _is=$(read_sys_val "$_ifc/bInterfaceSubClass" "")
                        _ip=$(read_sys_val "$_ifc/bInterfaceProtocol" "")
                        case "$_ic" in
                            01|03|07|08|09|0b|0e) is_excluded=1 ;;
                            e0)
                                if [ "$_is" = "01" ] && [ "$_ip" = "01" ]; then
                                    is_excluded=1
                                elif [ "$_is" = "01" ] && [ "$_ip" = "03" ]; then
                                    is_tracked_tether=1
                                fi
                                ;;
                            ef)
                                [ "$_is" = "04" ] && [ "$_ip" = "01" ] && is_tracked_tether=1
                                ;;
                            ff)
                                [ "$_is" = "42" ] && [ "$_ip" = "01" ] && is_tracked_tether=1
                                ;;
                            02)
                                if [ "$_is" = "0d" ] || [ "$_is" = "06" ]; then
                                    [ "$_is_android_str" -eq 1 ] && is_tracked_tether=1
                                fi
                                ;;
                        esac
                    done
                    [ "$is_excluded" -eq 1 ] && continue
                    [ "$is_tracked_tether" -eq 1 ] || continue
                    logger -t usb_watchdog "Rebinding tracked USB tether device $dname (${_dev_vp:-unknown})"
                    echo "$dname" > /sys/bus/usb/drivers/usb/unbind 2>/dev/null || true
                    sleep 1
                    echo "$dname" > /sys/bus/usb/drivers/usb/bind 2>/dev/null || true
                done
                sleep 3
                ifup "$TETH_SEC"
            fi

            if wd_probe_usb_v4 "$TETH_IF" "$_v4_tgts"; then
                FAIL_COUNT=0
                printf '0\n' > "$_fc_file" 2>/dev/null || true
                V4_UP=1
                GW_OK=1
                LAST_ERR=""
            elif [ "$FAIL_COUNT" -gt 8 ]; then
                FAIL_COUNT=8
                printf '8\n' > "$_fc_file" 2>/dev/null || true
            fi
            wd_emit_state "$_cur_conf_p" "$TETH_IF" 1 "$V4_UP" "$V6_UP" "$GW_OK"
            sleep 10
        fi
    done
    if [ "$_any_emitted" -eq 0 ] && [ -n "$_first_ok_if" ]; then
        FAIL_COUNT=0
        LAST_ERR=""
        wd_emit_state "$_cur_conf_p" "$_first_ok_if" 1 1 "$_first_ok_v6" 1
    fi
done
