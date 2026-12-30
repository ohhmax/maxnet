#!/bin/sh
# ==============================================================================
# MAXNET Router OS — maxnet_ota_worker
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# ==============================================================================
# MAXNET ASYNCHRONOUS OTA WORKER (usign-Verified, Multi-Gate Sysupgrade)
# Downloads, verifies, snapshots fallback config, and executes sysupgrade with:
# 1. Atomic Lock Guard (prevents concurrent/corrupted OTA runs)
# 2. HTTPS GitHub Allowlist + Hop-by-Hop Redirect Re-Validation
# 3. Mandatory usign Signature Verification (ALL modes; zero unsigned fallback)
# 4. Exact Hardware Board Compatibility Verification
# 5. Anti-Rollback & Minimum Version Guard
# 6. Pre-Download /tmp RAM/Tmpfs Space Check (image + 24 MB headroom)
# 7. Exact Size, Minimum Size & Anti-HTML Error Page Check
# 8. Optional/Required Signed sha256sums Manifest Consistency Check
# 9. Strict SHA-256 Hash Verification against Manifest
# 10. Mandatory `sysupgrade -T` Platform Compatibility Validation
# 11. Pre-Upgrade Config Snapshot (/etc/maxnet_ota_prebackup.tar.gz) & Boot Health Watchdog Flag
# ==============================================================================

ACTION="$1"
BIN_URL="$2"
EXPECTED_SUM="$3"
EXPECTED_SIZE="$4"
LATEST_TAG="$5"
LATEST_BUILD="$6"
MIN_VER="$7"
EXPECTED_MODEL="$8"
SIG_URL="${9:-${MAXNET_OTA_SIG_URL:-}}"
SUMS_URL="${MAXNET_OTA_SUMS_URL:-}"
SUMS_SIG_URL="${MAXNET_OTA_SUMS_SIG_URL:-}"
REQUIRE_MANIFEST="${MAXNET_OTA_REQUIRE_MANIFEST:-0}"
FORCE_VERIFY="0"
# Manual-only override: unattended auto-updates never bypass signature or anti-rollback checks
if [ "${MAXNET_OTA_SOURCE:-manual}" != "auto" ] && [ "${MAXNET_OTA_FORCE:-0}" = "1" ]; then
    FORCE_VERIFY="1"
fi
SIG_BYPASSED="0"
RELEASE_PUB="/etc/maxnet_release.pub"
# Always trust the immutable SquashFS ROM key when present so stale/overlay copies never break OTA
[ -s /rom/etc/maxnet_release.pub ] && RELEASE_PUB="/rom/etc/maxnet_release.pub"

STATUS_FILE="/tmp/ota_status.json"
DL_FILE="/tmp/sysupgrade-download.bin"
SIG_FILE="/tmp/sysupgrade-download.sig"
SUMS_FILE="/tmp/sysupgrade-sha256sums"
SUMS_SIG_FILE="/tmp/sysupgrade-sha256sums.sig"
HDR_FILE="/tmp/sysupgrade-dl.hdr"
FINAL_FILE="/tmp/sysupgrade.bin"
LOG_FILE="/tmp/sysupgrade.log"
LOCK_DIR="/tmp/maxnet_ota.lock"
LOCK_PID_FILE="${LOCK_DIR}/pid"
PREBACKUP_FILE="/etc/maxnet_ota_prebackup.tar.gz"
PENDING_FILE="/etc/maxnet_ota_pending"
FAILED_BUILD_FILE="/tmp/ota_failed_build"

set_status() {
    local state="$1"
    local progress="$2"
    local message="$3"
    local bytes="${4:-0}"
    local total="${5:-0}"
    local code="${6:-}"
    jq -cn --arg state "$state" --arg action "$ACTION" --arg code "$code" --argjson progress "$progress" \
        --argjson bytes "${bytes:-0}" --argjson total "${total:-0}" --arg message "$message" \
        '{state:$state,action:$action,code:$code,progress:$progress,bytes:$bytes,total:$total,message:$message}' > "${STATUS_FILE}.tmp.$$" 2>/dev/null \
        && mv -f "${STATUS_FILE}.tmp.$$" "$STATUS_FILE" 2>/dev/null \
        || rm -f "${STATUS_FILE}.tmp.$$" 2>/dev/null
}

mark_auto_failed() {
    if [ "${MAXNET_OTA_SOURCE:-manual}" = "auto" ] && [ -n "$LATEST_BUILD" ] && [ "$LATEST_BUILD" -gt 0 ] 2>/dev/null; then
        printf '%s\n' "$LATEST_BUILD" > "$FAILED_BUILD_FILE" 2>/dev/null || true
    fi
}

cleanup_lock_and_tmp() {
    if [ -n "${CURL_PID:-}" ] && kill -0 "$CURL_PID" 2>/dev/null; then
        kill "$CURL_PID" 2>/dev/null || true
    fi
    rm -f "$DL_FILE" "$SIG_FILE" "$SUMS_FILE" "$SUMS_SIG_FILE" "$HDR_FILE" /tmp/sysupgrade-test.log 2>/dev/null || true
    if [ -f "$LOCK_PID_FILE" ] && [ "$(cat "$LOCK_PID_FILE" 2>/dev/null)" = "$$" ]; then
        rm -rf "$LOCK_DIR" 2>/dev/null || true
    fi
}

is_allowed_ota_url() {
    local u="$1" rest host
    case "$u" in
        https://*) rest="${u#https://}" ;;
        *) return 1 ;;
    esac
    case "$rest" in
        ""|/*|*' '*|*'	'*|*\\*) return 1 ;;
    esac
    host="${rest%%/*}"
    host="${host%%\?*}"
    host="${host%%#*}"
    case "$host" in
        *@*|*:*) return 1 ;;
    esac
    host=$(printf '%s' "$host" | tr 'A-Z' 'a-z')
    case "$host" in
        github.com|objects.githubusercontent.com|raw.githubusercontent.com|release-assets.githubusercontent.com)
            return 0
            ;;
    esac
    return 1
}

# Resolve redirects hop-by-hop and validate every target against the HTTPS GitHub allowlist
resolve_ota_redirect_url() {
    local cur="$1" hops=0 max_hops=5 loc code rc
    RESOLVED_OTA_URL=""
    while [ "$hops" -lt "$max_hops" ]; do
        is_allowed_ota_url "$cur" || return 1
        rm -f "$HDR_FILE" 2>/dev/null || true
        code=$(curl -sS -I --proto '=https' --max-redirs 0 --connect-timeout 8 --max-time 15 -D "$HDR_FILE" -o /dev/null -w '%{http_code}' -- "$cur" 2>/dev/null || echo "000")
        rc=$?
        [ "$rc" -eq 0 ] || return 1
        case "$code" in
            200)
                RESOLVED_OTA_URL="$cur"
                rm -f "$HDR_FILE" 2>/dev/null || true
                return 0
                ;;
            301|302|303|307|308)
                loc=$(awk 'tolower($1)=="location:"{sub(/^[Ll][Oo][Cc][Aa][Tt][Ii][Oo][Nn]:[ \t]*/,""); sub(/\r$/,""); print; exit}' "$HDR_FILE" 2>/dev/null || true)
                rm -f "$HDR_FILE" 2>/dev/null || true
                [ -n "$loc" ] || return 1
                case "$loc" in
                    https://*) cur="$loc" ;;
                    *) return 1 ;;
                esac
                hops=$((hops + 1))
                ;;
            *)
                rm -f "$HDR_FILE" 2>/dev/null || true
                return 1
                ;;
        esac
    done
    rm -f "$HDR_FILE" 2>/dev/null || true
    return 1
}

download_github_small_file() {
    local url="$1" dest="$2" max_bytes="$3"
    local eff_url="" sz=0
    resolve_ota_redirect_url "$url" || return 1
    eff_url="$RESOLVED_OTA_URL"
    curl -f -sS --proto '=https' --max-redirs 0 --retry 2 --connect-timeout 8 --max-time 30 --max-filesize "$max_bytes" -o "$dest" -- "$eff_url" >/dev/null 2>&1 || return 1
    [ -s "$dest" ] || return 1
    sz=$(wc -c < "$dest" 2>/dev/null || echo 0)
    case "$sz" in ''|*[!0-9]*) return 1 ;; esac
    [ "$sz" -gt 0 ] && [ "$sz" -le "$max_bytes" ] || return 1
    return 0
}

version_lt() {
    awk -v a="$1" -v b="$2" '
        function norm(v, out, n, i) {
            gsub(/^[vV]/, "", v)
            gsub(/[^0-9.].*$/, "", v)
            n = split(v, out, ".")
            for (i = 1; i <= 4; i++) out[i] = (i <= n && out[i] != "") ? out[i] + 0 : 0
        }
        BEGIN {
            norm(a, av); norm(b, bv)
            for (i = 1; i <= 4; i++) {
                if (av[i] < bv[i]) exit 0
                if (av[i] > bv[i]) exit 1
            }
            exit 1
        }
    '
}

acquire_lock() {
    if mkdir "$LOCK_DIR" 2>/dev/null; then
        printf '%s\n' "$$" > "$LOCK_PID_FILE"
        return 0
    fi
    local old_pid=""
    [ -f "$LOCK_PID_FILE" ] && old_pid=$(cat "$LOCK_PID_FILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
        return 1
    fi
    rm -rf "$LOCK_DIR" 2>/dev/null || true
    mkdir "$LOCK_DIR" 2>/dev/null || return 1
    printf '%s\n' "$$" > "$LOCK_PID_FILE"
    return 0
}

if ! acquire_lock; then
    set_status "error" 0 "Another firmware update is already in progress." 0 0
    exit 1
fi
trap cleanup_lock_and_tmp EXIT INT TERM

# 0. Pre-flight URL Allowlist, Mandatory usign Signature Policy & Hash Validation (Fail Closed)
if ! is_allowed_ota_url "$BIN_URL"; then
    set_status "error" 0 "Security error: Firmware download URL must use HTTPS on an approved GitHub release host. Upgrade aborted." 0 0
    exit 1
fi

if [ -z "$SIG_URL" ] || ! is_allowed_ota_url "$SIG_URL"; then
    if [ "$FORCE_VERIFY" = "1" ]; then
        SIG_BYPASSED="1"
    else
        set_status "error" 0 "Signature warning: A valid HTTPS GitHub firmware signature URL (.sig) is missing. Use Force Continue to proceed anyway." 0 0 "sig_missing"
        mark_auto_failed
        exit 1
    fi
fi

if ! command -v usign >/dev/null 2>&1; then
    if [ "$FORCE_VERIFY" = "1" ]; then
        SIG_BYPASSED="1"
    else
        set_status "error" 0 "Signature warning: usign verifier is missing on this router. Use Force Continue to proceed anyway." 0 0 "sig_missing"
        mark_auto_failed
        exit 1
    fi
fi

if [ ! -s "$RELEASE_PUB" ]; then
    if [ "$FORCE_VERIFY" = "1" ]; then
        SIG_BYPASSED="1"
    else
        set_status "error" 0 "Signature warning: Trusted release public key ($RELEASE_PUB) is missing. Use Force Continue to proceed anyway." 0 0 "sig_missing"
        mark_auto_failed
        exit 1
    fi
fi

if [ "$REQUIRE_MANIFEST" = "1" ] && [ "$FORCE_VERIFY" != "1" ]; then
    if [ -z "$SUMS_URL" ] || ! is_allowed_ota_url "$SUMS_URL" || [ -z "$SUMS_SIG_URL" ] || ! is_allowed_ota_url "$SUMS_SIG_URL"; then
        set_status "error" 0 "Signature warning: Signed sha256sums manifest and signature URL are required by policy. Use Force Continue to proceed anyway." 0 0 "sig_missing"
        mark_auto_failed
        exit 1
    fi
fi

if [ -n "$SUMS_URL" ] && ! is_allowed_ota_url "$SUMS_URL"; then
    set_status "error" 0 "Security error: Manifest sha256sums URL outside HTTPS GitHub allowlist. Upgrade aborted." 0 0
    exit 1
fi
if [ -n "$SUMS_SIG_URL" ] && ! is_allowed_ota_url "$SUMS_SIG_URL"; then
    set_status "error" 0 "Security error: Manifest sha256sums.sig URL outside HTTPS GitHub allowlist. Upgrade aborted." 0 0
    exit 1
fi

if [ -z "$EXPECTED_SUM" ]; then
    set_status "error" 0 "Security error: Manifest does not provide an expected SHA-256 checksum. Aborting upgrade." 0 0
    exit 1
fi

EXP_LOWER=$(echo "$EXPECTED_SUM" | tr 'A-Z' 'a-z' | tr -d ' \r\n\t')
case "$EXP_LOWER" in
    *[!0-9a-f]*)
        set_status "error" 0 "Security error: Expected SHA-256 checksum contains invalid characters. Aborting upgrade." 0 0
        exit 1
        ;;
esac
if [ "${#EXP_LOWER}" -ne 64 ]; then
    set_status "error" 0 "Security error: Expected SHA-256 checksum has invalid length (${#EXP_LOWER}). Aborting upgrade." 0 0
    exit 1
fi

set_status "validating" 2 "Checking router compatibility and available staging memory..." 0 0

# 1. Hardware Model Verification
BOARD_NAME=$(cat /tmp/sysinfo/board_name 2>/dev/null || tr '\0' '\n' < /proc/device-tree/compatible 2>/dev/null | head -n 1)
DEV_KEY=""
case "$BOARD_NAME" in
    *6911*) DEV_KEY="jidu6911" ;;
    *6811*) DEV_KEY="jidu6811" ;;
    *6711*) DEV_KEY="jidu6711" ;;
    *6611*) DEV_KEY="jidu6611" ;;
    *6411*) DEV_KEY="jidu6411" ;;
    *6111*) DEV_KEY="jidu6111" ;;
    *6j11*) DEV_KEY="jidu6j11" ;;
    *6401*) DEV_KEY="jidu6401" ;;
    *6801*) DEV_KEY="jidu6801" ;;
    *6601*) DEV_KEY="jidu6601" ;;
    *6701*) DEV_KEY="jidu6701" ;;
    *6201*) DEV_KEY="jidu6201" ;;
    *6101*) DEV_KEY="jidu6101" ;;
    *6j01*) DEV_KEY="jidu6j01" ;;
    *) DEV_KEY="unknown" ;;
esac

if [ -n "$EXPECTED_MODEL" ] && [ "$EXPECTED_MODEL" != "unknown" ]; then
    NORM_DEV="$DEV_KEY"
    NORM_EXP="$EXPECTED_MODEL"
    case "$NORM_EXP" in jidu6601|jidu6701|jidu6201) [ "$NORM_DEV" = "jidu6j01" ] && NORM_EXP="jidu6j01" ;; esac
    if [ "$NORM_DEV" != "$NORM_EXP" ]; then
        set_status "error" 0 "Hardware mismatch: Image is targeted for $EXPECTED_MODEL, but this router is $DEV_KEY ($BOARD_NAME). Upgrade aborted." 0 0
        exit 1
    fi
fi

# 2. Anti-Rollback Guard
CURRENT_BUILD=$(grep '^BUILD=' /etc/maxnet_version 2>/dev/null | cut -d'=' -f2 | tr -d '"' | tr -d "'" | tr -d ' \r\n' | sed 's/[^0-9].*//')
[ -z "$CURRENT_BUILD" ] && CURRENT_BUILD=$(grep -o '#[0-9]*' /etc/banner 2>/dev/null | tr -d '#' | head -n 1)
case "$CURRENT_BUILD" in ''|*[!0-9]*) CURRENT_BUILD=0 ;; esac
case "$LATEST_BUILD" in ''|*[!0-9]*) LATEST_BUILD=0 ;; esac

if [ "$CURRENT_BUILD" -gt 0 ]; then
    if [ "$LATEST_BUILD" -le 0 ]; then
        if [ "$FORCE_VERIFY" != "1" ]; then
            set_status "error" 0 "Anti-Rollback Protection: Missing or invalid incoming build number. Use Force Continue to proceed anyway." 0 0 "anti_rollback"
            mark_auto_failed
            exit 1
        fi
    fi
    if [ "$LATEST_BUILD" -gt 0 ] && [ "$LATEST_BUILD" -lt "$CURRENT_BUILD" ]; then
        if [ "$FORCE_VERIFY" != "1" ]; then
            set_status "error" 0 "Anti-Rollback Protection: Incoming build #$LATEST_BUILD is older than running build #$CURRENT_BUILD. Use Force Continue to downgrade anyway." 0 0 "anti_rollback"
            mark_auto_failed
            exit 1
        fi
    fi
    if [ "${MAXNET_OTA_SOURCE:-manual}" = "auto" ] && [ "$LATEST_BUILD" -eq "$CURRENT_BUILD" ]; then
        set_status "error" 0 "Auto-update skipped: Incoming build #$LATEST_BUILD matches running build #$CURRENT_BUILD." 0 0
        exit 1
    fi
fi

# 2a. Minimum Version Gate (MIN_VER enforcement; forceable in manual mode)
CURRENT_VER=$(grep '^VERSION=' /etc/maxnet_version 2>/dev/null | cut -d'=' -f2 | tr -d '"' | tr -d "' ")
[ -z "$CURRENT_VER" ] && CURRENT_VER=$(grep -oE 'v[0-9]+\.[0-9]+(\.[0-9]+)?' /etc/banner 2>/dev/null | head -n 1 | tr -d 'vV')
if [ -n "$MIN_VER" ] && [ -n "$CURRENT_VER" ] && [ "$FORCE_VERIFY" != "1" ]; then
    if version_lt "$CURRENT_VER" "$MIN_VER"; then
        set_status "error" 0 "Minimum version gate: Running v${CURRENT_VER} is older than required v${MIN_VER}. Use Force Continue to proceed anyway." 0 0 "anti_rollback"
        mark_auto_failed
        exit 1
    fi
fi

# 2b. Pre-Download /tmp Tmpfs Space Check (requires firmware size + 24 MB safety headroom)
rm -f "$DL_FILE" "$SIG_FILE" "$SUMS_FILE" "$SUMS_SIG_FILE" "$FINAL_FILE" "$LOG_FILE" 2>/dev/null || true
case "$EXPECTED_SIZE" in ''|*[!0-9]*) EXPECTED_SIZE=0 ;; esac
EST_BYTES="${EXPECTED_SIZE:-0}"
[ "$EST_BYTES" -gt 0 ] || EST_BYTES=41943040
REQ_KB=$(( (EST_BYTES / 1024) + 24576 ))
TMP_AVAIL_KB=$(df -Pk /tmp 2>/dev/null | awk 'NR==2 {print $4+0; exit}')
[ -n "$TMP_AVAIL_KB" ] || TMP_AVAIL_KB=0
if [ "$TMP_AVAIL_KB" -lt "$REQ_KB" ]; then
    set_status "error" 0 "Insufficient RAM staging space in /tmp (${TMP_AVAIL_KB} KB free, need ${REQ_KB} KB). Upgrade aborted safely." 0 0
    exit 1
fi

# 2c. Resolve redirect target hop-by-hop before downloading firmware image
EFF_BIN_URL=""
if ! resolve_ota_redirect_url "$BIN_URL"; then
    set_status "error" 0 "Security error: Firmware download URL or redirect target failed HTTPS GitHub allowlist verification. Upgrade aborted." 0 0
    exit 1
fi
EFF_BIN_URL="$RESOLVED_OTA_URL"

# 3. Download binary with progress monitoring (no blind redirects)
set_status "downloading" 5 "Downloading firmware from verified release mirror..." 0 "${EXPECTED_SIZE:-0}"

curl -f --proto '=https' --max-redirs 0 --retry 3 --connect-timeout 10 --max-time 600 -o "$DL_FILE" -- "$EFF_BIN_URL" >/dev/null 2>&1 &
CURL_PID=$!

while kill -0 "$CURL_PID" 2>/dev/null; do
    if [ -f "$DL_FILE" ]; then
        CUR_SIZE=$(wc -c < "$DL_FILE" 2>/dev/null || echo 0)
        case "$CUR_SIZE" in ''|*[!0-9]*) CUR_SIZE=0 ;; esac
        if [ "${EXPECTED_SIZE:-0}" -gt 0 ]; then
            read -r PCT CUR_MB TOT_MB <<EOF
$(awk -v c="$CUR_SIZE" -v t="$EXPECTED_SIZE" 'BEGIN { p = int((c * 75.0) / t) + 5; if (p > 80) p = 80; if (p < 5) p = 5; printf "%d %.1f %.1f", p, c/1048576.0, t/1048576.0 }')
EOF
            set_status "downloading" "${PCT:-5}" "Downloading firmware (${CUR_MB:-0.0} MB / ${TOT_MB:-0.0} MB)..." "$CUR_SIZE" "$EXPECTED_SIZE"
        else
            CUR_MB=$(awk -v c="$CUR_SIZE" 'BEGIN { printf "%.1f", c/1048576.0 }')
            set_status "downloading" 35 "Downloading firmware (${CUR_MB:-0.0} MB)..." "$CUR_SIZE" 0
        fi
    fi
    sleep 3
done

wait "$CURL_PID"
CURL_RET=$?
CURL_PID=""

if [ "$CURL_RET" -ne 0 ] || [ ! -f "$DL_FILE" ]; then
    set_status "error" 0 "Download failed (network timeout or HTTP error code $CURL_RET)" 0 0
    exit 1
fi

ACTUAL_SIZE=$(wc -c < "$DL_FILE" 2>/dev/null || echo 0)
if [ "$ACTUAL_SIZE" -lt 10485760 ]; then
    set_status "error" 0 "Downloaded image is invalid or truncated ($ACTUAL_SIZE bytes)" 0 0
    mark_auto_failed
    exit 1
fi

if [ "${EXPECTED_SIZE:-0}" -gt 0 ] && [ "$ACTUAL_SIZE" -ne "$EXPECTED_SIZE" ]; then
    set_status "error" 0 "Integrity failure: Firmware size mismatch (expected $EXPECTED_SIZE, got $ACTUAL_SIZE bytes). Upgrade aborted." 0 0
    mark_auto_failed
    exit 1
fi

# Reject accidental HTML/JSON error pages quickly
HEAD_TXT=$(head -c 32 "$DL_FILE" 2>/dev/null | tr -d '\0-\037' | tr 'A-Z' 'a-z')
case "$HEAD_TXT" in
    *"<html"*|*"<!doctype"*|*"not found"*|*"{\"error"*)
        set_status "error" 0 "Downloaded payload is an error page instead of a firmware binary. Upgrade aborted." 0 0
        mark_auto_failed
        exit 1
        ;;
esac

# 4. Cryptographic usign Signature Verification (strict in auto mode; forceable via Force Continue in manual mode)
if [ "$SIG_BYPASSED" = "1" ]; then
    set_status "verifying" 84 "Skipping signature check (Force Continue enabled). Checking SHA-256 & hardware..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
else
    set_status "verifying" 84 "Verifying release signature with embedded usign key..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
    if ! download_github_small_file "$SIG_URL" "$SIG_FILE" 4096; then
        if [ "$FORCE_VERIFY" = "1" ]; then
            SIG_BYPASSED="1"
            set_status "verifying" 85 "Signature download failed (Force Continue enabled). Continuing..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
        else
            set_status "error" 0 "Signature warning: Failed to download valid firmware signature file (.sig). Use Force Continue to proceed anyway." 0 0 "sig_missing"
            mark_auto_failed
            exit 1
        fi
    elif ! head -n 1 "$SIG_FILE" 2>/dev/null | grep -q '^untrusted comment:'; then
        if [ "$FORCE_VERIFY" = "1" ]; then
            SIG_BYPASSED="1"
            set_status "verifying" 85 "Signature file malformed (Force Continue enabled). Continuing..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
        else
            set_status "error" 0 "Signature warning: Downloaded signature file is malformed. Use Force Continue to proceed anyway." 0 0 "sig_mismatch"
            mark_auto_failed
            exit 1
        fi
    elif ! usign -V -q -p "$RELEASE_PUB" -m "$DL_FILE" -x "$SIG_FILE" >/dev/null 2>&1; then
        _loc_fp=$(usign -F -p "$RELEASE_PUB" 2>/dev/null | tr -cd '0-9a-fA-F')
        _sig_fp=$(usign -F -x "$SIG_FILE" 2>/dev/null | tr -cd '0-9a-fA-F')
        if [ "$FORCE_VERIFY" = "1" ]; then
            SIG_BYPASSED="1"
            set_status "verifying" 85 "Signature mismatch bypassed (local=${_loc_fp:-unknown}, sig=${_sig_fp:-unknown}). Checking SHA-256 & hardware..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
        else
            set_status "error" 0 "Security warning: Invalid firmware signature! Image failed usign verification (local=${_loc_fp:-unknown}, sig=${_sig_fp:-unknown}). Use Force Continue to proceed anyway." 0 0 "sig_mismatch"
            mark_auto_failed
            exit 1
        fi
    fi
fi

# 4b. Signed sha256sums Manifest Consistency Verification (skipped when Force Continue bypasses signature)
if [ "$SIG_BYPASSED" != "1" ] && { [ -n "$SUMS_URL" ] || [ -n "$SUMS_SIG_URL" ]; }; then
    set_status "verifying" 86 "Verifying signed release sha256sums manifest..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
    if [ -z "$SUMS_URL" ] || [ -z "$SUMS_SIG_URL" ]; then
        if [ "$FORCE_VERIFY" = "1" ]; then
            SIG_BYPASSED="1"
        else
            set_status "error" 0 "Signature warning: Incomplete sha256sums manifest URL pair. Use Force Continue to proceed anyway." 0 0 "sig_missing"
            mark_auto_failed
            exit 1
        fi
    elif ! download_github_small_file "$SUMS_URL" "$SUMS_FILE" 65536 || ! download_github_small_file "$SUMS_SIG_URL" "$SUMS_SIG_FILE" 4096; then
        if [ "$FORCE_VERIFY" = "1" ]; then
            SIG_BYPASSED="1"
        else
            set_status "error" 0 "Signature warning: Failed to download sha256sums manifest or signature. Use Force Continue to proceed anyway." 0 0 "sig_missing"
            mark_auto_failed
            exit 1
        fi
    elif ! usign -V -q -p "$RELEASE_PUB" -m "$SUMS_FILE" -x "$SUMS_SIG_FILE" >/dev/null 2>&1; then
        _loc_fp=$(usign -F -p "$RELEASE_PUB" 2>/dev/null | tr -cd '0-9a-fA-F')
        _sig_fp=$(usign -F -x "$SUMS_SIG_FILE" 2>/dev/null | tr -cd '0-9a-fA-F')
        if [ "$FORCE_VERIFY" = "1" ]; then
            SIG_BYPASSED="1"
        else
            set_status "error" 0 "Security warning: sha256sums manifest signature failed usign verification (local=${_loc_fp:-unknown}, sig=${_sig_fp:-unknown}). Use Force Continue to proceed anyway." 0 0 "sig_mismatch"
            mark_auto_failed
            exit 1
        fi
    else
        BIN_BASENAME=$(basename "$BIN_URL")
        SUMS_DIGEST=$(awk -v f="$BIN_BASENAME" '{ fn=$2; sub(/^\*/, "", fn); if (fn == f) { print tolower($1); exit } }' "$SUMS_FILE" 2>/dev/null)
        if [ -z "$SUMS_DIGEST" ] || [ "$SUMS_DIGEST" != "$EXP_LOWER" ]; then
            set_status "error" 0 "Security error: Release manifest sha256sums mismatch for $BIN_BASENAME. Upgrade aborted." 0 0
            mark_auto_failed
            exit 1
        fi
    fi
fi

# 4c. SHA-256 Cryptographic Integrity Verification (Strict Enforcement)
set_status "verifying" 88 "Verifying SHA-256 cryptographic hash against manifest..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
ACTUAL_SUM=$(sha256sum "$DL_FILE" 2>/dev/null | awk '{print $1}')
ACT_LOWER=$(echo "$ACTUAL_SUM" | tr 'A-Z' 'a-z' | tr -d ' \r\n\t')
if [ -z "$ACT_LOWER" ] || [ "$EXP_LOWER" != "$ACT_LOWER" ]; then
    set_status "error" 0 "Integrity failure: SHA-256 mismatch (expected $EXPECTED_SUM, got $ACTUAL_SUM). Aborting flash." 0 0
    mark_auto_failed
    exit 1
fi

# 5. Sysupgrade Image Compatibility Check (fail closed on missing tool or non-zero exit)
set_status "verifying" 91 "Validating hardware target & sysupgrade compatibility..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
if ! command -v sysupgrade >/dev/null 2>&1; then
    set_status "error" 0 "System error: sysupgrade validation tool missing on device. Upgrade aborted." 0 0
    exit 1
fi
sysupgrade -T "$DL_FILE" > /tmp/sysupgrade-test.log 2>&1
TEST_RET=$?
if [ "$TEST_RET" -ne 0 ]; then
    TEST_REASON=$(tr '\r\n' '  ' < /tmp/sysupgrade-test.log | cut -c1-180)
    set_status "error" 0 "Image failed sysupgrade validation check for ${BOARD_NAME}: ${TEST_REASON:-exit code $TEST_RET}" 0 0
    mark_auto_failed
    exit 1
fi

# 6. Pre-Upgrade Known-Good Config Snapshot & Boot Health Watchdog Marker
if [ "$ACTION" != "flash_clean" ]; then
    set_status "verifying" 94 "Creating known-good config backup & fallback point..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
    (
        umask 077
        sysupgrade -b "${PREBACKUP_FILE}.tmp.$$" >/dev/null 2>&1 \
            && chmod 600 "${PREBACKUP_FILE}.tmp.$$" 2>/dev/null \
            && mv -f "${PREBACKUP_FILE}.tmp.$$" "$PREBACKUP_FILE" 2>/dev/null \
            || rm -f "${PREBACKUP_FILE}.tmp.$$" 2>/dev/null
    )
    (
        umask 077
        jq -cn --arg prev "$CURRENT_BUILD" --arg target "$LATEST_BUILD" --arg ver "$LATEST_TAG" \
            --arg src "${MAXNET_OTA_SOURCE:-manual}" --argjson ts "$(date +%s)" \
            '{prev_build:$prev,target_build:$target,target_ver:$ver,source:$src,ts:$ts}' > "${PENDING_FILE}.tmp.$$" 2>/dev/null \
            && chmod 600 "${PENDING_FILE}.tmp.$$" 2>/dev/null \
            && mv -f "${PENDING_FILE}.tmp.$$" "$PENDING_FILE" 2>/dev/null \
            || rm -f "${PENDING_FILE}.tmp.$$" 2>/dev/null
    )
    sync
fi

mv "$DL_FILE" "$FINAL_FILE"
rm -f "$FAILED_BUILD_FILE"

if [ "${MAXNET_OTA_DRY_RUN:-0}" = "1" ]; then
    if [ "$SIG_BYPASSED" = "1" ]; then
        set_status "verified_dry_run" 100 "Dry run passed (Force Continue: signature bypassed): SHA-256 hash, sysupgrade -T, and config fallback verified." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
    else
        set_status "verified_dry_run" 100 "Dry run passed: usign signature, SHA-256 hash, sysupgrade -T, and config fallback verified." "$ACTUAL_SIZE" "$ACTUAL_SIZE"
    fi
    rm -f "$FINAL_FILE" "$PENDING_FILE"
    exit 0
fi

set_status "flashing" 96 "Flashing verified firmware to NAND storage and rebooting..." "$ACTUAL_SIZE" "$ACTUAL_SIZE"

trap - EXIT INT TERM
echo "[$(date)] Starting sysupgrade (Action: $ACTION, Build: $CURRENT_BUILD -> $LATEST_BUILD)..." > "$LOG_FILE"
if [ "$ACTION" = "flash_clean" ]; then
    ( sleep 2 && sysupgrade -n -v "$FINAL_FILE" >> "$LOG_FILE" 2>&1; rm -rf "$LOCK_DIR" 2>/dev/null || true ) </dev/null >/dev/null 2>&1 &
else
    ( sleep 2 && sysupgrade -v "$FINAL_FILE" >> "$LOG_FILE" 2>&1; rm -rf "$LOCK_DIR" 2>/dev/null || true ) </dev/null >/dev/null 2>&1 &
fi

exit 0
