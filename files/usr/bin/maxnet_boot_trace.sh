#!/bin/sh
# ==============================================================================
# MAXNET Router OS — maxnet_boot_trace
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# MAXNET Lightweight 3-Boot Persistent Blackbox / Root-Cause Tracer
# OpenWrt procd lacks oom_score_adj; drop inherited -500/-1000 so tracer stays killable.
echo 100 > "/proc/$$/oom_score_adj" 2>/dev/null || true
# RAM buffer: /tmp/maxnet_boot_current.log (zero flash wear during normal uptime)
# Flash ring: /etc/maxnet_boots/boot_{0,1,2}.log (max 24 KB each => ~72 KB total)

BOOT_DIR="/etc/maxnet_boots"
RAM_LOG="/tmp/maxnet_boot_current.log"
STATE_FILE="/tmp/maxnet_boot_trace.state"
MARKER_FILE="$BOOT_DIR/clean_shutdown"
MAX_BYTES=24576
INTERVAL=60
FLUSH_EVERY=10
PID_FILE="/var/run/maxnet_boot_trace.pid"

mkdir -p "$BOOT_DIR" 2>/dev/null

cap_file() {
    local f="$1" max_b="${2:-$MAX_BYTES}" mode_keep="${3:-}"
    [ -f "$f" ] || return 0
    local sz
    sz=$(wc -c < "$f" 2>/dev/null || echo 0)
    if [ "${sz:-0}" -gt "$max_b" ] 2>/dev/null; then
        tail -c "$((max_b - 512))" "$f" > "${f}.tmp.$$" 2>/dev/null && mv -f "${f}.tmp.$$" "$f" 2>/dev/null || rm -f "${f}.tmp.$$" 2>/dev/null
    fi
    [ -n "$mode_keep" ] && chmod "$mode_keep" "$f" 2>/dev/null || true
}

cap_file_inplace() {
    # Preserve open inode/fd for append-mode daemon logs (e.g. /tmp/cf_quick.log)
    local f="$1" max_b="${2:-262144}" keep_b
    [ -f "$f" ] || return 0
    keep_b=$((max_b / 2))
    local sz
    sz=$(wc -c < "$f" 2>/dev/null || echo 0)
    if [ "${sz:-0}" -gt "$max_b" ] 2>/dev/null; then
        tail -c "$keep_b" "$f" > "${f}.tmp.$$" 2>/dev/null && cat "${f}.tmp.$$" > "$f" 2>/dev/null
        rm -f "${f}.tmp.$$" 2>/dev/null || true
    fi
}

prune_stale_tmp() {
    find /tmp -maxdepth 1 \( -name 'health_*.tmp' -o -name '_hv_user_prev*.json' \) -mmin +15 -exec rm -f {} + 2>/dev/null || true
    find /tmp -maxdepth 1 \( -name 'phone_static_*' -o -name 'usb_ncm_*' \) -mmin +120 -exec rm -f {} + 2>/dev/null || true
    [ -d /tmp/multilink_state ] && find /tmp/multilink_state -maxdepth 1 -type f -mmin +120 -exec rm -f {} + 2>/dev/null || true
}

flush_to_flash() {
    [ -f "$RAM_LOG" ] || return 0
    cap_file "$RAM_LOG"
    cp "$RAM_LOG" "$BOOT_DIR/boot_0.log.tmp.$$" 2>/dev/null && mv "$BOOT_DIR/boot_0.log.tmp.$$" "$BOOT_DIR/boot_0.log" 2>/dev/null || rm -f "$BOOT_DIR/boot_0.log.tmp.$$" 2>/dev/null
    cap_file "/var/log/maxnet_health_audit.log"
    cap_file "/tmp/maxnet_api_trace.log" "$MAX_BYTES" "0600"
    cap_file_inplace "/tmp/cf_quick.log" 262144
    prune_stale_tmp
}

read_mem_line() {
    awk '
      /^MemTotal:/     { mt=int($2/1024) }
      /^MemFree:/      { mf=int($2/1024) }
      /^MemAvailable:/ { ma=int($2/1024) }
      /^Slab:/         { sl=int($2/1024) }
      /^SUnreclaim:/   { su=int($2/1024) }
      /^SwapTotal:/    { st=int($2/1024) }
      /^SwapFree:/     { sf=int($2/1024) }
      /^AnonPages:/    { ap=int($2/1024) }
      END { printf "mem=%d/%dMB avail=%dMB free=%dMB slab=%dMB(unrec=%dMB) anon=%dMB zram_free=%d/%dMB", (mt-ma), mt, ma, mf, sl, su, ap, sf, st }
    ' /proc/meminfo 2>/dev/null
}

top_procs() {
    # Single-pass awk over /proc/[0-9]*/status (avoids per-PID fork storm)
    awk '
      FNR == 1 {
        if (rss + 0 > 2048 && n != "") printf "%d\t%s\n", rss, n
        n = ""; rss = 0
      }
      /^Name:/  { n = $2 }
      /^VmRSS:/ { rss = $2 + 0 }
      END { if (rss + 0 > 2048 && n != "") printf "%d\t%s\n", rss, n }
    ' /proc/[0-9]*/status 2>/dev/null | sort -rn | head -n 5 | awk -F'\t' '{ printf "%s(%dMB) ", $2, int($1/1024) }'
}

max_temp_c() {
    local best=0 t
    for z in /sys/class/thermal/thermal_zone*/temp; do
        [ -r "$z" ] || continue
        read -r t < "$z" 2>/dev/null || continue
        [ -n "$t" ] && [ "$t" -gt "$best" ] 2>/dev/null && best="$t"
    done
    [ "$best" -gt 1000 ] && echo "$((best / 1000))C" || echo "${best}C"
}

daemon_states() {
    local out="" d
    for d in uhttpd maxnet_wsd dnsmasq tailscaled; do
        if pidof "$d" >/dev/null 2>&1; then
            out="${out}${d}=UP "
        fi
    done
    echo "$out"
}

write_snapshot() {
    local tag="${1:-PERIODIC}"
    local ts up load mem temp daemons procs
    ts=$(date '+%Y-%m-%d %H:%M:%S' 2>/dev/null)
    read -r up _ < /proc/uptime 2>/dev/null
    up=${up%%.*}
    load=$(awk '{print $1","$2","$3}' /proc/loadavg 2>/dev/null)
    mem=$(read_mem_line)
    temp=$(max_temp_c)
    daemons=$(daemon_states)
    printf '[%s] [%s] up=%ss load=%s temp=%s | %s\n' "$ts" "$tag" "${up:-0}" "${load:-0}" "$temp" "$mem" >> "$RAM_LOG"
    if [ "$tag" != "PERIODIC" ]; then
        procs=$(top_procs)
        [ -n "$procs" ] && printf '  top_rss: %s| daemons: %s\n' "$procs" "$daemons" >> "$RAM_LOG"
    fi
    case "$tag" in
        *WSD_DOWN*)
            logread 2>/dev/null | grep -E 'maxnet_wsd|procd' | tail -n 20 | sed 's/^/  wsd_log: /' >> "$RAM_LOG"
            ubus call service list '{"name":"maxnet_wsd"}' 2>/dev/null | sed 's/^/  wsd_ubus: /' >> "$RAM_LOG"
            ;;
    esac
}

cmd_init_boot() {
    # Rotate last 3 boots only once per boot_id
    local bid prev_bid prev_clean model kver
    bid=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null)
    prev_bid=""
    [ -f "$BOOT_DIR/last_boot_id" ] && prev_bid=$(cat "$BOOT_DIR/last_boot_id" 2>/dev/null)

    if [ "$bid" != "$prev_bid" ]; then
        [ -f "$BOOT_DIR/boot_1.log" ] && mv -f "$BOOT_DIR/boot_1.log" "$BOOT_DIR/boot_2.log" 2>/dev/null
        [ -f "$BOOT_DIR/boot_0.log" ] && mv -f "$BOOT_DIR/boot_0.log" "$BOOT_DIR/boot_1.log" 2>/dev/null
        if [ -f "$MARKER_FILE" ]; then
            prev_clean="CLEAN_SHUTDOWN"
            rm -f "$MARKER_FILE" 2>/dev/null
        else
            prev_clean="UNCLEAN_RESET_OR_POWER_LOSS"
        fi
        model=$(cat /tmp/sysinfo/model 2>/dev/null || echo "MaxNet Router")
        kver=$(uname -r 2>/dev/null)
        {
            printf '=== BOOT START %s | %s | kernel %s | prev=%s ===\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$model" "$kver" "$prev_clean"
            printf '  boot_id=%s\n' "$bid"
            printf '  cmdline=%s\n' "$(cat /proc/cmdline 2>/dev/null)"
        } > "$RAM_LOG"
        echo "$bid" > "$BOOT_DIR/last_boot_id" 2>/dev/null
        write_snapshot "BOOT"
        flush_to_flash
    elif [ ! -f "$RAM_LOG" ] && [ -f "$BOOT_DIR/boot_0.log" ]; then
        cp "$BOOT_DIR/boot_0.log" "$RAM_LOG" 2>/dev/null
    fi
}

cmd_shutdown() {
    write_snapshot "CLEAN_SHUTDOWN"
    date '+%s' > "$MARKER_FILE" 2>/dev/null
    flush_to_flash
}

cmd_daemon() {
    if [ -f "$PID_FILE" ]; then
        local oldp ocmd
        oldp=$(cat "$PID_FILE" 2>/dev/null | tr -dc '0-9')
        if [ -n "$oldp" ] && [ "$oldp" != "$$" ] && kill -0 "$oldp" 2>/dev/null; then
            ocmd=$(tr '\0' ' ' < "/proc/${oldp}/cmdline" 2>/dev/null || true)
            case "$ocmd" in *maxnet_boot_trace*) exit 0 ;; esac
        fi
    fi
    echo "$$" > "$PID_FILE" 2>/dev/null
    trap 'cmd_shutdown; rm -f "$PID_FILE"; exit 0' TERM INT

    cmd_init_boot
    local last_dmesg_ts="" last_dmesg_line=""
    local tick=0
    local anomaly ma su dmesg_buf new_errs new_last_line new_last_ts

    while true; do
        sleep "$INTERVAL" &
        wait $! 2>/dev/null || break
        tick=$((tick + 1))
        anomaly=""

        # Fast check RAM/DMA & Slab
        ma=$(awk '/^MemAvailable:/ {print int($2/1024)}' /proc/meminfo 2>/dev/null)
        su=$(awk '/^SUnreclaim:/ {print int($2/1024)}' /proc/meminfo 2>/dev/null)
        if [ -n "$ma" ] && [ "$ma" -lt 32 ] 2>/dev/null; then
            anomaly="LOW_DMA"
        elif [ -n "$su" ] && [ "$su" -gt 75 ] 2>/dev/null; then
            anomaly="HIGH_SLAB"
        fi

        # Check core daemon alive
        if ! pidof maxnet_wsd >/dev/null 2>&1; then
            anomaly="${anomaly:+${anomaly},}WSD_DOWN"
        fi

        # Watermark-based kernel log delta (works accurately even after ring buffer wraps)
        dmesg_buf=$(dmesg 2>/dev/null | tail -n 200)
        new_errs=""
        if [ -n "$dmesg_buf" ]; then
            if [ -n "$last_dmesg_line" ] || [ -n "$last_dmesg_ts" ]; then
                new_errs=$(printf '%s\n' "$dmesg_buf" | awk -v last_ts="$last_dmesg_ts" -v last_line="$last_dmesg_line" '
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
                                }
                            }
                        } else {
                            start = (NR > 50 ? NR - 49 : 1)
                            for (i = start; i <= NR; i++) print lines[i]
                        }
                    }' | grep -iE 'panic|oops|oom|killed process|fatal|crash|call trace|BUG:|watchdog|brownout|over-current|usb.*disconnect|ath11k.*(crash|assert|failed|reset)|xhci.*died' | tail -n 3)
            fi
            new_last_line="${dmesg_buf##*
}"
            if [ -n "$new_last_line" ]; then
                case "$new_last_line" in
                    \[*\]*)
                        new_last_ts="${new_last_line#\[}"
                        new_last_ts="${new_last_ts%%\]*}"
                        new_last_ts="${new_last_ts#"${new_last_ts%%[![:space:]]*}"}"
                        ;;
                    *) new_last_ts="" ;;
                esac
                last_dmesg_line="$new_last_line"
                [ -n "$new_last_ts" ] && last_dmesg_ts="$new_last_ts"
            fi
            if [ -n "$new_errs" ]; then
                anomaly="${anomaly:+${anomaly},}KERNEL_EVENT"
                write_snapshot "$anomaly"
                printf '%s\n' "$new_errs" | sed 's/^/  kern: /' >> "$RAM_LOG"
                flush_to_flash
                tick=0
                continue
            fi
        fi

        # Cap API trace & quick tunnel logs every tick (cheap size check)
        cap_file "/tmp/maxnet_api_trace.log" "$MAX_BYTES" "0600"
        cap_file_inplace "/tmp/cf_quick.log" 262144

        if [ -n "$anomaly" ]; then
            write_snapshot "$anomaly"
            flush_to_flash
            tick=0
        elif [ "$tick" -ge "$FLUSH_EVERY" ]; then
            write_snapshot "PERIODIC"
            flush_to_flash
            tick=0
        fi
    done
}

case "$1" in
    shutdown) cmd_shutdown ;;
    snapshot) cmd_init_boot; write_snapshot "${2:-MANUAL}"; flush_to_flash ;;
    flush)    flush_to_flash ;;
    *)        cmd_daemon ;;
esac
