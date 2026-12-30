#!/bin/sh
# ==============================================================================
# MAXNET OS 2-HOUR 5-MINUTE RECURRING HEALTH & KERNEL LOG WATCHDOG DAEMON
# Engineered & Developed by Mahendra Mali - Max (c) 2026
# ==============================================================================

AUDIT_LOG="/var/log/maxnet_health_audit.log"
CRASH_SNAP="/etc/maxnet_last_anomaly.log"
WEBHOOK_URL="http://127.0.0.1:8080/cgi-bin/webhooks"
CONF_FILE="/etc/maxnet_webhooks.json"
PIDFILE="/var/run/maxnet_health_watchdog.pid"

# Single Instance Protection
if [ -f "$PIDFILE" ]; then
    OLD_PID=$(cat "$PIDFILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$OLD_PID" ] && [ -d "/proc/$OLD_PID" ] && [ "$OLD_PID" != "$$" ]; then
        _pcmd=$(tr '\0' ' ' < "/proc/$OLD_PID/cmdline" 2>/dev/null || true)
        case "$_pcmd" in *maxnet_health_watchdog*) exit 0 ;; esac
    fi
fi
echo "$$" > "$PIDFILE"
trap 'rm -f "$PIDFILE"; exit' INT TERM EXIT

mkdir -p /var/log

dispatch_alert() {
    title="$1"
    msg="$2"
    level="$3"
    ev_type="$4"
    reason="${5:-}"
    proof="${6:-}"

    [ ! -f "$CONF_FILE" ] && return
    read -r m_en ev_en <<EOF_CF
$(jq -r --arg et "$ev_type" '[((.master_enabled // false) | tostring), (if (.events | type) == "object" and (.events | has($et)) then (.events[$et] | tostring) else "true" end)] | @tsv' "$CONF_FILE" 2>/dev/null || echo "false true")
EOF_CF
    [ "$m_en" != "true" ] && return
    if [ ! -f /etc/maxnet_event_routing.json ] && [ "$ev_en" = "false" ]; then
        return
    fi

    [ -r /www/cgi-bin/lib/auth_check.sh ] && . /www/cgi-bin/lib/auth_check.sh 2>/dev/null || true
    ikey=""
    type get_internal_webhook_key >/dev/null 2>&1 && ikey=$(get_internal_webhook_key)

    payload=$(jq -c -n --arg t "$title" --arg m "$msg" --arg l "$level" --arg et "$ev_type" --arg rs "$reason" --arg pf "$proof" \
        '{action:"dispatch", title:$t, message:$m, level:$l, event_type:$et, reason:$rs, proof:$pf}')
    
    ( curl -s -m 6 -X POST "$WEBHOOK_URL" \
        -H "Content-Type: application/json" \
        -H "Authorization: Internal ${ikey}" \
        -d "$payload" </dev/null >/dev/null 2>&1 ) &
}

set_oom_adj() {
    local _pid="$1" _val="$2" _cur=""
    [ -r "/proc/${_pid}/oom_score_adj" ] || return 0
    IFS= read -r _cur < "/proc/${_pid}/oom_score_adj" 2>/dev/null || return 0
    [ "$_cur" = "$_val" ] || echo "$_val" > "/proc/${_pid}/oom_score_adj" 2>/dev/null || true
}

get_top_mem_readable() {
    awk '
        FNR == 1 {
            if (p != "" && rss > 0 && name !~ /^(sh|ash|awk|top|grep|sed|cat|cut|head|tail|ps|sleep|curl|jq)$/) {
                printf "%d\t%s\n", rss, name
            }
            p = FILENAME; sub(/^\/proc\//, "", p); sub(/\/status$/, "", p)
            name = ""; rss = 0
        }
        /^Name:/ { name = $2 }
        /^VmRSS:/ { rss = $2 + 0 }
        END {
            if (p != "" && rss > 0 && name !~ /^(sh|ash|awk|top|grep|sed|cat|cut|head|tail|ps|sleep|curl|jq)$/) {
                printf "%d\t%s\n", rss, name
            }
        }
    ' /proc/[0-9]*/status 2>/dev/null | sort -rn | head -n 4 | awk -F'\t' '{
        mb = $1 / 1024
        n = $2; gsub(/[{}]/, "", n)
        printf "%s%s (%.1f MB)", (NR>1?", ":""), n, mb
    }'
}

can_send_alert_cd() {
    local _file="$1" _cd="$2" _now _last=0
    _now=$(date +%s 2>/dev/null || echo 0)
    [ -r "$_file" ] && IFS= read -r _last < "$_file" 2>/dev/null || _last=0
    case "$_last" in ''|*[!0-9]*) _last=0 ;; esac
    if [ $((_now - _last)) -ge "$_cd" ]; then
        printf '%s\n' "$_now" > "$_file" 2>/dev/null || true
        return 0
    fi
    return 1
}

FRAG_STREAK=0
OP_MODE_CACHE=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
[ -r /usr/lib/maxnet/net_helpers.sh ] && . /usr/lib/maxnet/net_helpers.sh 2>/dev/null || true
MEM_CD_FILE="/tmp/.maxnet_wd_mem_cd"
FRAG_CD_FILE="/tmp/.maxnet_wd_frag_cd"
CPU_CD_FILE="/tmp/.maxnet_wd_cpu_cd"
RELAYD_CD_FILE="/tmp/.maxnet_wd_relayd_cd"
echo -200 > "/proc/$$/oom_score_adj" 2>/dev/null || true

CYCLE=0
DMESG_WM_FILE="/tmp/.maxnet_watchdog_dmesg_wm"
LAST_DMESG_TS=""
LAST_DMESG_LINE=""
if [ -r "$DMESG_WM_FILE" ]; then
    {
        IFS= read -r LAST_DMESG_TS || LAST_DMESG_TS=""
        IFS= read -r LAST_DMESG_LINE || LAST_DMESG_LINE=""
    } < "$DMESG_WM_FILE" 2>/dev/null || true
fi

rotate_audit_log() {
    [ -f "$AUDIT_LOG" ] || return 0
    local sz
    sz=$(wc -c < "$AUDIT_LOG" 2>/dev/null || echo 0)
    if [ "${sz:-0}" -gt 65536 ] 2>/dev/null; then
        tail -n 120 "$AUDIT_LOG" > "${AUDIT_LOG}.tmp" 2>/dev/null && mv -f "${AUDIT_LOG}.tmp" "$AUDIT_LOG" || true
        rm -f "${AUDIT_LOG}.tmp"
    fi
}

log_msg() {
    rotate_audit_log
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$AUDIT_LOG"
}

write_crash_snap() {
    # Anomaly-only persistent snapshot (hard-capped <=4KB, zero writes during healthy operation)
    local _kind="$1" _detail="$2" _do_sync="${3:-0}" _tmp="${CRASH_SNAP}.tmp.$$" _up="?"
    IFS=' ' read -r _up _ < /proc/uptime 2>/dev/null || true
    _up="${_up%%.*}s"
    {
        printf '[%s] %s | up=%s | load=%s | phys_avail=%sMB zram_free=%sMB comb_used=%s%%\n' \
            "$(date '+%Y-%m-%d %H:%M:%S')" "$_kind" "$_up" "$LOAD" "$((MEM_AVAIL / 1024))" "$((SWAP_FREE / 1024))" "$EFF_PCT"
        grep -E '^(MemFree|Slab|SUnreclaim|AnonPages|SwapFree):' /proc/meminfo 2>/dev/null | tr '\n' ' '
        printf '\n%s\n' "$_detail"
    } | head -c 3800 > "$_tmp" 2>/dev/null || { rm -f "$_tmp"; return 0; }
    chmod 600 "$_tmp" 2>/dev/null || true
    mv -f "$_tmp" "$CRASH_SNAP" 2>/dev/null || rm -f "$_tmp"
    [ "$_do_sync" = "1" ] && sync 2>/dev/null || true
}

log_msg "=== MAXNET CONTINUOUS HEALTH & KERNEL WATCHDOG STARTED (5-Min Intervals) ==="

while true; do
    CYCLE=$((CYCLE + 1))
    TS=$(date '+%Y-%m-%d %H:%M:%S')

    # 1. CPU Utilization & Load Average (builtin read, includes iowait in idle)
    read -r _l1 _l2 _l3 _ < /proc/loadavg 2>/dev/null || { _l1=0; _l2=0; _l3=0; }
    LOAD="${_l1}, ${_l2}, ${_l3}"
    
    # Calculate CPU % from /proc/stat
    read -r cpu u n s i io irq sirq st _ < /proc/stat
    prev_idle=$((i + io))
    prev_total=$((u + n + s + i + io + irq + sirq + st))
    sleep 1
    read -r cpu u n s i io irq sirq st _ < /proc/stat
    curr_idle=$((i + io))
    curr_total=$((u + n + s + i + io + irq + sirq + st))
    diff_idle=$((curr_idle - prev_idle))
    diff_total=$((curr_total - prev_total))
    if [ "$diff_total" -gt 0 ]; then
        CPU_USAGE=$((100 * (diff_total - diff_idle) / diff_total))
    else
        CPU_USAGE=0
    fi

    # 2. Combined Memory Pool: Physical RAM + ZRAM Swap (single awk pass)
    MEM_TOTAL=0; MEM_FREE=0; MEM_AVAIL=""; SWAP_TOTAL=0; SWAP_FREE=0
    read -r MEM_TOTAL MEM_FREE MEM_AVAIL SWAP_TOTAL SWAP_FREE <<EOF
$(awk '
    /^MemTotal:/     {t=$2}
    /^MemFree:/      {f=$2}
    /^MemAvailable:/ {a=$2}
    /^SwapTotal:/    {st=$2}
    /^SwapFree:/     {sf=$2}
    END {printf "%d %d %s %d %d\n", t+0, f+0, a, st+0, sf+0}
' /proc/meminfo 2>/dev/null)
EOF
    [ -z "$MEM_AVAIL" ] && MEM_AVAIL="${MEM_FREE:-0}"
    case "$MEM_TOTAL" in ''|*[!0-9]*) MEM_TOTAL=0 ;; esac
    case "$MEM_AVAIL" in ''|*[!0-9]*) MEM_AVAIL=0 ;; esac
    case "$SWAP_TOTAL" in ''|*[!0-9]*) SWAP_TOTAL=0 ;; esac
    case "$SWAP_FREE" in ''|*[!0-9]*) SWAP_FREE=0 ;; esac
    # Use real physical MemAvailable for RAM pressure alerts (do NOT double-count ZRAM SwapFree)
    if [ "$MEM_TOTAL" -gt 0 ]; then
        MEM_USED=$(( (MEM_TOTAL - MEM_AVAIL) * 100 / MEM_TOTAL ))
    else
        MEM_USED=0
    fi
    PHYS_AVAIL_MB=$((MEM_AVAIL / 1024))
    ZRAM_FREE_MB=$((SWAP_FREE / 1024))
    EFF_AVAIL_MB="$PHYS_AVAIL_MB"
    EFF_PCT="$MEM_USED"

    # 3. Kernel Log Audit (single dmesg call with timestamp/line watermark)
    DMESG_BUF=$(dmesg 2>/dev/null | tail -n 200)
    NEW_DMESG=""
    if [ -n "$DMESG_BUF" ]; then
        if [ -n "$LAST_DMESG_LINE" ] || [ -n "$LAST_DMESG_TS" ]; then
            NEW_DMESG=$(printf '%s\n' "$DMESG_BUF" | awk -v last_ts="$LAST_DMESG_TS" -v last_line="$LAST_DMESG_LINE" '
                { lines[NR] = $0; if (last_line != "" && $0 == last_line) seen = NR }
                END {
                    if (seen > 0) {
                        for (i = seen + 1; i <= NR; i++) print lines[i]
                    } else if (last_ts != "") {
                        lt = last_ts + 0
                        for (i = 1; i <= NR; i++) {
                            if (match(lines[i], /^\[[[:space:]]*[0-9]+\.[0-9]+\]/)) {
                                s = substr(lines[i], RSTART + 1, RLENGTH - 2)
                                gsub(/[[:space:]]/, "", s)
                                if ((s + 0) > lt) print lines[i]
                            } else {
                                print lines[i]
                            }
                        }
                    } else {
                        start = (NR > 100 ? NR - 99 : 1)
                        for (i = start; i <= NR; i++) print lines[i]
                    }
                }')
        else
            NEW_DMESG=$(printf '%s\n' "$DMESG_BUF" | tail -n 100)
        fi
        NEW_LAST_LINE="${DMESG_BUF##*
}"
        if [ -n "$NEW_LAST_LINE" ]; then
            case "$NEW_LAST_LINE" in
                \[*\]*)
                    NEW_LAST_TS="${NEW_LAST_LINE#\[}"
                    NEW_LAST_TS="${NEW_LAST_TS%%\]*}"
                    NEW_LAST_TS="${NEW_LAST_TS#"${NEW_LAST_TS%%[![:space:]]*}"}"
                    ;;
                *) NEW_LAST_TS="" ;;
            esac
            LAST_DMESG_LINE="$NEW_LAST_LINE"
            [ -n "$NEW_LAST_TS" ] && LAST_DMESG_TS="$NEW_LAST_TS"
            printf '%s\n%s\n' "$LAST_DMESG_TS" "$LAST_DMESG_LINE" > "${DMESG_WM_FILE}.tmp.$$" 2>/dev/null && mv -f "${DMESG_WM_FILE}.tmp.$$" "$DMESG_WM_FILE" 2>/dev/null || rm -f "${DMESG_WM_FILE}.tmp.$$" 2>/dev/null
        fi
    fi
    DMESG_ERR_RE='kernel panic|fatal|oom-killer|segmentation fault|out of memory|\boops\b|\bBUG:|call trace:|watchdog reset|wdt reset|xhci.*(died|host controller not responding)|ath11k.*(crash|fw assert|failed to|reset)|(mt7915e|mt7996e|mt76).*(timeout|mcu|hang|hung|crash|reset)|brownout|over-current'
    DMESG_ERRS=$(printf '%s\n' "$NEW_DMESG" | grep -iE "$DMESG_ERR_RE" | tail -n 3)
    DMESG_ALLOC_WARN=$(printf '%s\n' "$NEW_DMESG" | grep -iE 'page allocation failure|order:[3-9].*failed|DMA.*alloc.*fail' | tail -n 2)
    DMESG_WARNS=$(printf '%s\n' "$NEW_DMESG" | grep -iE 'warn|error|fail|downshift|check cabling|under-voltage|thermal.*throttl|bad block|ecc.*error|crc.*error' | grep -v -iE 'loop|link|page allocation failure' | grep -v -iE "$DMESG_ERR_RE" | tail -n 3)

    # 4. System Log Audit (logread)
    LOGREAD_ERRS=$(logread | tail -n 100 | grep -iE 'syntax error|crash|terminated abnormally|bad substitution' | tail -n 5)

    # 5. Core Services Health Check & Auto-Healing
    PROC_UHTTPD=$(pgrep -x uhttpd >/dev/null && echo "OK" || echo "DOWN")
    if pgrep -x maxnet_wsd >/dev/null 2>&1 && { ! type maxnet_wsd_http_healthy >/dev/null 2>&1 || maxnet_wsd_http_healthy; }; then
        PROC_WSD="OK"
    else
        PROC_WSD="DOWN"
    fi
    PROC_MONITOR=$(pgrep -f '[m]axnet_alert_monitor\.sh' >/dev/null && echo "OK" || echo "DOWN")
    PROC_DNSMASQ=$(pgrep -x dnsmasq >/dev/null && echo "OK" || echo "DOWN")
    PROC_AVAHI=$(pgrep -x avahi-daemon >/dev/null && echo "OK" || echo "DOWN")

    # Protect essential control-plane services without risking kernel OOM deadlock (-1000)
    for p in procd ubusd netifd hostapd wpa_supplicant; do
        for pid in $(pidof "$p" 2>/dev/null); do
            set_oom_adj "$pid" -500
        done
    done
    for p in dnsmasq dropbear odhcpd relayd; do
        for pid in $(pidof "$p" 2>/dev/null); do
            set_oom_adj "$pid" -200
        done
    done
    for p in uhttpd maxnet_wsd; do
        for pid in $(pidof "$p" 2>/dev/null); do
            set_oom_adj "$pid" -100
        done
    done
    for p in tailscaled; do
        for pid in $(pidof "$p" 2>/dev/null); do
            set_oom_adj "$pid" 0
        done
    done
    for p in smbd dufs wsdd2; do
        for pid in $(pidof "$p" 2>/dev/null); do
            set_oom_adj "$pid" 100
        done
    done

    # Self-healing if any daemon was killed
    if [ "$PROC_UHTTPD" = "DOWN" ]; then
        /etc/init.d/uhttpd restart >/dev/null 2>&1
    fi
    if [ "$PROC_WSD" = "DOWN" ] && [ -x /etc/init.d/maxnet_wsd ]; then
        /etc/init.d/maxnet_wsd restart >/dev/null 2>&1 || true
    fi
    if [ "$PROC_MONITOR" = "DOWN" ] && [ -x /etc/init.d/maxnet_alert_monitor ]; then
        /etc/init.d/maxnet_alert_monitor restart >/dev/null 2>&1 || true
    fi
    if [ "$PROC_DNSMASQ" = "DOWN" ]; then
        IFS=' ' read -r _wd_up _ < /proc/uptime 2>/dev/null || _wd_up=999
        _wd_up="${_wd_up%%.*}"
        case "$_wd_up" in ''|*[!0-9]*) _wd_up=999 ;; esac
        if [ "$CYCLE" -eq 1 ] && [ "$_wd_up" -lt 60 ]; then
            logger -t maxnet_watchdog "dnsmasq process DOWN at uptime=${_wd_up}s (CYCLE 1 boot grace); skipping restart"
        else
            logger -t maxnet_watchdog "dnsmasq process DOWN; restarting dnsmasq"
            /etc/init.d/dnsmasq restart >/dev/null 2>&1
        fi
    fi
    type ensure_encrypted_dns_safe >/dev/null 2>&1 && ensure_encrypted_dns_safe 1 >/dev/null 2>&1 || true
    if [ "$PROC_AVAHI" = "DOWN" ] && [ -x /etc/init.d/avahi-daemon ]; then
        avahi-daemon -k >/dev/null 2>&1 || true
        pgrep -x avahi-daemon >/dev/null 2>&1 || rm -f /var/run/avahi-daemon/pid 2>/dev/null || true
        /etc/init.d/avahi-daemon restart >/dev/null 2>&1 || /etc/init.d/avahi-daemon start >/dev/null 2>&1 || true
    fi
    OP_MODE_CACHE=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
    if [ "$OP_MODE_CACHE" = "repeater" ] && [ -x /etc/init.d/relayd ]; then
        WWAN_LIVE=$(ubus -t 2 call network.interface.wwan status 2>/dev/null | jq -r '.up // false' 2>/dev/null)
        if [ "$WWAN_LIVE" = "true" ]; then
            if ! pgrep -x relayd >/dev/null 2>&1; then
                logger -t maxnet_watchdog "relayd PID missing with wwan up; triggering 40-maxnet-wwan recovery"
                date +%s > "$RELAYD_CD_FILE" 2>/dev/null || true
                ACTION=ifup INTERFACE=wwan /bin/sh /etc/hotplug.d/iface/40-maxnet-wwan >/dev/null 2>&1 || true
            elif type relayd_sockets_healthy >/dev/null 2>&1 && ! relayd_sockets_healthy "" ""; then
                if can_send_alert_cd "$RELAYD_CD_FILE" 180; then
                    logger -t maxnet_watchdog "relayd_sockets_healthy failed (relayd alive); triggering 40-maxnet-wwan recovery"
                    ACTION=ifup INTERFACE=wwan /bin/sh /etc/hotplug.d/iface/40-maxnet-wwan >/dev/null 2>&1 || true
                else
                    logger -t maxnet_watchdog "relayd_sockets_healthy failed; recovery skipped due to 180s cooldown"
                fi
            fi
        fi
        STA_DEV=$(ubus -t 2 call network.interface.wwan6 status 2>/dev/null | jq -r '.l3_device // .device // empty' 2>/dev/null)
        if [ -n "$STA_DEV" ] && [ -d "/sys/class/net/$STA_DEV" ]; then
            HAS_STALE_V6=$(ip -6 addr show dev "$STA_DEV" scope global 2>/dev/null | awk '
                /inet6 [23][0-9a-fA-F:]+/ { got=1; next }
                got && /valid_lft/ {
                    if ($0 !~ /preferred_lft 0sec/) {
                        is_forever=0; vl=0
                        for(i=1;i<=NF;i++) if($i=="valid_lft") {
                            if ($(i+1) == "forever") { is_forever=1; break }
                            v=$(i+1); gsub(/[^0-9]/,"",v); vl=(v==""?0:v+0)
                        }
                        if (!is_forever && vl > 0) {
                            if (best == 0 || vl > best) best = vl
                            if (minv == 0 || vl < minv) minv = vl
                        }
                    }
                    got=0
                }
                END { print (best > 0 && minv > 0 && best - minv >= 60) ? 1 : 0 }')
            if [ "${HAS_STALE_V6:-0}" = "1" ] && can_send_alert_cd "/tmp/.maxnet_wd_wwan6_cd" 30; then
                logger -t maxnet_watchdog "Stale upstream IPv6 prefix detected on $STA_DEV; refreshing wwan6"
                ifup wwan6 >/dev/null 2>&1 || true
            fi
        fi
    fi

    # 6. Physical Port Carriers (builtin read)
    CARRIER_LAN=""
    for p in /sys/class/net/lan*; do
        [ -d "$p" ] || continue
        pname="${p##*/}"
        cstate=0
        IFS= read -r cstate < "$p/carrier" 2>/dev/null || cstate=0
        CARRIER_LAN="$CARRIER_LAN $pname:$cstate"
    done

    # Write audit block (bounded in RAM tmpfs)
    rotate_audit_log
    # Cap append-mode /tmp/cf_quick.log and prune stale /tmp runtime artifacts
    if [ -f /tmp/cf_quick.log ]; then
        _cf_sz=$(wc -c < /tmp/cf_quick.log 2>/dev/null || echo 0)
        if [ "${_cf_sz:-0}" -gt 262144 ] 2>/dev/null; then
            tail -c 131072 /tmp/cf_quick.log > "/tmp/cf_quick.log.tmp.$$" 2>/dev/null && cat "/tmp/cf_quick.log.tmp.$$" > /tmp/cf_quick.log 2>/dev/null
            rm -f "/tmp/cf_quick.log.tmp.$$" 2>/dev/null || true
        fi
    fi
    find /tmp -maxdepth 1 \( -name 'health_*.tmp' -o -name '_hv_user_prev*.json' \) -mmin +15 -exec rm -f {} + 2>/dev/null || true
    find /tmp -maxdepth 1 -name 'phone_static_*' -mmin +120 -exec rm -f {} + 2>/dev/null || true
    [ -d /tmp/multilink_state ] && find /tmp/multilink_state -maxdepth 1 -type f -mmin +120 -exec rm -f {} + 2>/dev/null || true
    printf '%s\n[CYCLE %s] - %s\nCPU: %s%% | Load: %s | RAM: %s MB free (%s%% used) | ZRAM: %s MB free\nCore Daemons: uhttpd=%s, wsd=%s, alert_monitor=%s, dnsmasq=%s\nLAN Carriers:%s\nKernel Errors: %s\nKernel Warnings: %s\nSystem Log Errors: %s\n%s\n' \
        "--------------------------------------------------------------------------------" \
        "$CYCLE" "$TS" "$CPU_USAGE" "$LOAD" "$PHYS_AVAIL_MB" "$MEM_USED" "$ZRAM_FREE_MB" \
        "$PROC_UHTTPD" "$PROC_WSD" "$PROC_MONITOR" "$PROC_DNSMASQ" "$CARRIER_LAN" \
        "${DMESG_ERRS:-None}" "${DMESG_WARNS:-None}" "${LOGREAD_ERRS:-None}" \
        "--------------------------------------------------------------------------------" >> "$AUDIT_LOG"

    # Anomaly Detection & Webhook Triggers (sustained >80% confirmed over a second sample with root-cause proof)
    if [ "$CPU_USAGE" -gt 80 ]; then
        read -r _ u2 n2 s2 i2 io2 irq2 sirq2 st2 _ < /proc/stat
        sleep 1
        read -r _ u3 n3 s3 i3 io3 irq3 sirq3 st3 _ < /proc/stat
        du=$(( (u3 - u2) + (n3 - n2) ))
        ds=$(( s3 - s2 ))
        di=$(( i3 - i2 ))
        dio=$(( io3 - io2 ))
        dirq=$(( irq3 - irq2 ))
        dsirq=$(( sirq3 - sirq2 ))
        dtot=$(( du + ds + di + dio + dirq + dsirq + (st3 - st2) ))
        if [ "$dtot" -gt 0 ]; then
            CPU_CHECK=$(( 100 * (dtot - di) / dtot ))
            P_USR=$(( 100 * du / dtot ))
            P_SYS=$(( 100 * ds / dtot ))
            P_SIRQ=$(( 100 * dsirq / dtot ))
            P_IRQ=$(( 100 * dirq / dtot ))
            P_IO=$(( 100 * dio / dtot ))
        else
            CPU_CHECK=0; P_USR=0; P_SYS=0; P_SIRQ=0; P_IRQ=0; P_IO=0
        fi
        if [ "$CPU_CHECK" -gt 80 ] && can_send_alert_cd "$CPU_CD_FILE" 900; then
            TOP_PROCS=$(top -bn1 2>/dev/null | awk '
                /^[[:space:]]*[0-9]+/ {
                    cpu=$7; cmd=$8;
                    if (cmd == "/bin/sh" && $9 != "") cmd=$9;
                    sub(/^.*\//, "", cmd); gsub(/[{}]/, "", cmd);
                    if (cmd ~ /^(top|grep|awk|sed|sh|ash|cut|head|tail)$/) next;
                    gsub(/[^0-9.]/, "", cpu);
                    printf "%s\t%s\n", cpu+0, cmd
                }' | sort -t"	" -k1 -nr | head -n 3 | awk -F'\t' '{printf "%s%s (%s%%)", (NR>1?", ":""), $2, $1}')
            if [ "$P_SIRQ" -ge 30 ]; then
                CPU_MSG="Router CPU hit ${CPU_CHECK}% due to heavy Wi-Fi or network traffic."
            elif [ "$P_IO" -ge 25 ]; then
                CPU_MSG="Router CPU hit ${CPU_CHECK}% while waiting on storage or memory."
            else
                CPU_MSG="Router CPU hit ${CPU_CHECK}%${TOP_PROCS:+, mostly used by ${TOP_PROCS}}."
            fi
            write_crash_snap "cpu_spike_${CPU_CHECK}pct" "usr=${P_USR}% sys=${P_SYS}% sirq=${P_SIRQ}% io=${P_IO}% top=${TOP_PROCS:-n/a}" 0
            dispatch_alert "High Router CPU (${CPU_CHECK}%)" "$CPU_MSG" "warning" "cpu_spike" "" ""
        fi
    fi

    # Physical RAM pressure alert (never masked by ZRAM SwapFree double-counting)
    if [ "$MEM_AVAIL" -gt 0 ] && [ "$MEM_AVAIL" -lt 20480 ] 2>/dev/null; then
        if can_send_alert_cd "$MEM_CD_FILE" 1800; then
            TOP_MEM=$(get_top_mem_readable)
            write_crash_snap "low_memory_phys${PHYS_AVAIL_MB}MB_zram${ZRAM_FREE_MB}MB" "top_mem=${TOP_MEM:-n/a}" 0
            dispatch_alert "Low Router Memory (${PHYS_AVAIL_MB} MB free)" \
                "Physical RAM available is low (${PHYS_AVAIL_MB} MB free, ${MEM_USED}% used; ZRAM ${ZRAM_FREE_MB} MB free).${TOP_MEM:+ Top apps: ${TOP_MEM}.}" \
                "danger" "system_error" "" ""
        fi
    fi

    # Separate quiet warning only for real allocation failures or sustained low contiguous DMA blocks + tight physical RAM
    ORD3_FREE=$(awk '{s=0; for(i=8;i<=NF;i++) s+=$i; total+=s} END{print total+0}' /proc/buddyinfo 2>/dev/null || echo 999)
    if [ "${ORD3_FREE:-999}" -lt 8 ] && [ "$MEM_AVAIL" -lt 20480 ] 2>/dev/null; then
        FRAG_STREAK=$((FRAG_STREAK + 1))
    else
        FRAG_STREAK=0
    fi
    if [ -n "$DMESG_ALLOC_WARN" ] || [ "$FRAG_STREAK" -ge 2 ]; then
        if can_send_alert_cd "$FRAG_CD_FILE" 3600; then
            write_crash_snap "dma_alloc_pressure_ord3_${ORD3_FREE}" "${DMESG_ALLOC_WARN:-ord3_free=$ORD3_FREE}" 0
            dispatch_alert "Memory Allocation Warning" \
                "Router is low on fast driver memory (${PHYS_AVAIL_MB} MB RAM free, ${ZRAM_FREE_MB} MB ZRAM free). If Wi-Fi or USB slows down, restart the router." \
                "warning" "system_error" "" ""
        fi
    fi

    if [ -n "$DMESG_ERRS" ]; then
        write_crash_snap "kernel_anomaly" "$DMESG_ERRS" 1
        dispatch_alert "Router System Error" \
            "A serious kernel error or crash was logged. Check System Health if the router restarts or slows down." \
            "danger" "system_error" "" "$(printf '%s' "$DMESG_ERRS" | head -n 1 | cut -c1-160)"
    fi

    if [ "$PROC_UHTTPD" = "DOWN" ] || [ "$PROC_WSD" = "DOWN" ] || [ "$PROC_MONITOR" = "DOWN" ]; then
        WSD_LOG_DIAG=$(logread 2>/dev/null | grep -E 'maxnet_wsd|procd' | tail -n 30 || true)
        WSD_UBUS_DIAG=$(ubus call service list '{"name":"maxnet_wsd"}' 2>/dev/null || true)
        log_msg "DAEMON_DOWN diag: uhttpd=$PROC_UHTTPD wsd=$PROC_WSD monitor=$PROC_MONITOR dnsmasq=$PROC_DNSMASQ"
        printf '%s\n%s\n%s\n%s\n' \
            "--- maxnet_wsd/procd logread ---" "${WSD_LOG_DIAG:-none}" \
            "--- ubus service list maxnet_wsd ---" "${WSD_UBUS_DIAG:-none}" >> "$AUDIT_LOG"
        write_crash_snap "daemon_down" "$(printf 'uhttpd=%s wsd=%s monitor=%s dnsmasq=%s\n--- maxnet_wsd/procd logread ---\n%s\n--- ubus service list maxnet_wsd ---\n%s' \
            "$PROC_UHTTPD" "$PROC_WSD" "$PROC_MONITOR" "$PROC_DNSMASQ" "${WSD_LOG_DIAG:-none}" "${WSD_UBUS_DIAG:-none}")" 1
        DOWN_LIST=""
        [ "$PROC_UHTTPD" = "DOWN" ] && DOWN_LIST="${DOWN_LIST:+$DOWN_LIST, }Web Server"
        [ "$PROC_WSD" = "DOWN" ] && DOWN_LIST="${DOWN_LIST:+$DOWN_LIST, }Core Service"
        [ "$PROC_MONITOR" = "DOWN" ] && DOWN_LIST="${DOWN_LIST:+$DOWN_LIST, }Alert Monitor"
        dispatch_alert "Router Service Restarting" \
            "${DOWN_LIST:-A core service} stopped unexpectedly and MAXNET restarted it automatically." \
            "danger" "system_error" "" ""
    fi

    # Automatic DFS radar / CAC-failure fallback: drop HE160 DFS -> non-DFS HE80 Ch 36 (30 dBm)
    [ -x /usr/lib/maxnet/wifi_reg_caps.sh ] && /usr/lib/maxnet/wifi_reg_caps.sh check-radar >/dev/null 2>&1 || true

    # Wait 300s (5 minutes) for next cycle, minus the 1s sleep in CPU calculation
    sleep 299
done
