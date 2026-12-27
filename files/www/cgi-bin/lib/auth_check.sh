#!/bin/sh
# ==============================================================================
# MAXNET ENTERPRISE CGI AUTHENTICATION GUARDIAN
# POSIX-Compliant Central Session Authorization Verifier
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# ==============================================================================

SESS_DIR="${SESS_DIR:-/tmp/sessions}"
AUTH_IDLE_TIMEOUT=604800 # 7 days session idle timeout

send_unauthorized() {
    printf "Status: 401 Unauthorized\r\n"
    printf "Content-Type: application/json\r\n"
    printf "Cache-Control: no-cache, no-store, must-revalidate\r\n\r\n"
    printf '{"error":"Unauthorized","message":"Authentication required or session expired"}\n'
    exit 0
}

require_auth() {
    # Allow preflight OPTIONS requests cleanly
    if [ "${REQUEST_METHOD:-}" = "OPTIONS" ]; then
        printf "Status: 204 No Content\r\n"
        printf "Content-Type: text/plain\r\n\r\n"
        exit 0
    fi

    # Preserve auth token extraction and track source for CSRF enforcement
    AUTH_TOKEN=""
    AUTH_SOURCE=""

    # 1. Check Authorization header (Bearer <token> or raw token)
    if [ -n "${HTTP_AUTHORIZATION:-}" ]; then
        AUTH_TOKEN=$(printf "%s" "$HTTP_AUTHORIZATION" | sed -e 's/^[bB][eE][aA][rR][eE][rR][ ]*//' -e 's/[ ]*$//')
        [ -n "$AUTH_TOKEN" ] && AUTH_SOURCE="bearer"
    fi

    # 2. Check X-Session-Token header
    if [ -z "$AUTH_TOKEN" ] && [ -n "${HTTP_X_SESSION_TOKEN:-}" ]; then
        AUTH_TOKEN="$HTTP_X_SESSION_TOKEN"
        AUTH_SOURCE="header"
    fi

    # 3. Check Cookie header (maxnet_token=... or token=..., strictly delimited)
    if [ -z "$AUTH_TOKEN" ] && [ -n "${HTTP_COOKIE:-}" ]; then
        AUTH_TOKEN=$(printf "%s" "$HTTP_COOKIE" | tr ';' '\n' | awk -F= '{k=$1; gsub(/^[ \t]+|[ \t]+$/,"",k); if(k=="maxnet_token"){v=$2; gsub(/^[ \t]+|[ \t]+$/,"",v); if(v ~ /^[a-f0-9]{32}$/){print v; exit}}}')
        [ -z "$AUTH_TOKEN" ] && AUTH_TOKEN=$(printf "%s" "$HTTP_COOKIE" | tr ';' '\n' | awk -F= '{k=$1; gsub(/^[ \t]+|[ \t]+$/,"",k); if(k=="token"){v=$2; gsub(/^[ \t]+|[ \t]+$/,"",v); if(v ~ /^[a-f0-9]{32}$/){print v; exit}}}')
        [ -n "$AUTH_TOKEN" ] && AUTH_SOURCE="cookie"
    fi

    # 4. Check query string (?token=... or &token=...)
    if [ -z "$AUTH_TOKEN" ] && [ -n "${QUERY_STRING:-}" ]; then
        AUTH_TOKEN=$(printf "%s" "$QUERY_STRING" | tr '&' '\n' | awk -F= '$1=="token"{print $2; exit}')
        [ -z "$AUTH_TOKEN" ] && AUTH_TOKEN=$(printf "%s" "$QUERY_STRING" | sed -n 's/.*token=\([a-f0-9]\{32\}\).*/\1/p')
        [ -n "$AUTH_TOKEN" ] && AUTH_SOURCE="query"
    fi

    # 5. Check small JSON body for POST requests if token not yet found (skip binary/multipart uploads)
    if [ -z "$AUTH_TOKEN" ] && [ "${REQUEST_METHOD:-}" = "POST" ]; then
        _is_valid_cl=0
        case "${CONTENT_LENGTH:-}" in
            ''|*[!0-9]*) ;;
            *) [ "${CONTENT_LENGTH:-0}" -gt 0 ] 2>/dev/null && [ "${CONTENT_LENGTH:-0}" -le 65536 ] 2>/dev/null && _is_valid_cl=1 ;;
        esac
        case "${CONTENT_TYPE:-}" in
            multipart/*|application/octet-stream*|*gzip*|application/x-tar*|application/vnd.*) _is_valid_cl=0 ;;
        esac
        case "${SCRIPT_NAME:-}" in
            */restore|*/adb_files) _is_valid_cl=0 ;;
        esac
        if [ "$_is_valid_cl" -eq 1 ]; then
            if [ -z "${POST_DATA:-}" ]; then
                POST_DATA=$(head -c "$CONTENT_LENGTH" 2>/dev/null)
                export POST_DATA
            fi
            if [ -n "$POST_DATA" ]; then
                if command -v jq >/dev/null 2>&1; then
                    AUTH_TOKEN=$(printf "%s" "$POST_DATA" | jq -r '.token // empty' 2>/dev/null)
                fi
                if [ -z "$AUTH_TOKEN" ]; then
                    AUTH_TOKEN=$(printf "%s" "$POST_DATA" | sed -n 's/.*"token"[ ]*:[ ]*"\([a-f0-9]*\)".*/\1/p')
                fi
                [ -n "$AUTH_TOKEN" ] && AUTH_SOURCE="body"
            fi
        fi
    fi

    # Enforce same-origin CSRF protection for non-Bearer mutating requests (MAX-SEC-013)
    case "${REQUEST_METHOD:-}" in
        POST|PUT|DELETE|PATCH)
            if [ "$AUTH_SOURCE" != "bearer" ]; then
                _csrf_block=0
                _sfs_lc=$(printf '%s' "${HTTP_SEC_FETCH_SITE:-}" | tr 'A-Z' 'a-z')
                [ "$_sfs_lc" = "cross-site" ] && _csrf_block=1
                _host_lc=$(printf '%s' "${HTTP_HOST:-}" | tr 'A-Z' 'a-z')
                if [ -n "${HTTP_ORIGIN:-}" ] && [ -n "$_host_lc" ]; then
                    _orig_lc=$(printf '%s' "$HTTP_ORIGIN" | tr 'A-Z' 'a-z')
                    if [ "$_orig_lc" = "null" ]; then
                        _csrf_block=1
                    else
                        _orig_host="${_orig_lc#http://}"
                        _orig_host="${_orig_host#https://}"
                        _orig_host="${_orig_host%%/*}"
                        [ "$_orig_host" != "$_host_lc" ] && _csrf_block=1
                    fi
                elif [ -n "${HTTP_REFERER:-}" ] && [ -n "$_host_lc" ]; then
                    _ref_lc=$(printf '%s' "$HTTP_REFERER" | tr 'A-Z' 'a-z')
                    _ref_host="${_ref_lc#http://}"
                    _ref_host="${_ref_host#https://}"
                    _ref_host="${_ref_host%%/*}"
                    [ "$_ref_host" != "$_host_lc" ] && _csrf_block=1
                fi
                if [ "$_csrf_block" -eq 1 ]; then
                    printf "Status: 403 Forbidden\r\n"
                    printf "Content-Type: application/json\r\n"
                    printf "Cache-Control: no-cache, no-store, must-revalidate\r\n\r\n"
                    printf '{"error":"Forbidden","message":"Cross-origin request blocked by CSRF policy"}\n'
                    exit 0
                fi
            fi
            ;;
    esac

    # Strict single-line token format validation: exactly 32 lowercase hex characters
    case "$AUTH_TOKEN" in
        ''|*[!a-f0-9]*) send_unauthorized ;;
    esac
    [ "${#AUTH_TOKEN}" -eq 32 ] || send_unauthorized

    SESS_FILE="$SESS_DIR/$AUTH_TOKEN"
    if [ ! -f "$SESS_FILE" ] || [ ! -s "$SESS_FILE" ]; then
        send_unauthorized
    fi

    # Check session expiration (idle timeout 7 days)
    NOW=$(date +%s 2>/dev/null || echo 0)
    RAW_LAST=0
    LAST_ACTIVE=0
    if command -v jq >/dev/null 2>&1; then
        _sess_meta=$(jq -r '[(.last_active // 0), (.created // 0)] | @tsv' "$SESS_FILE" 2>/dev/null)
        if [ -n "$_sess_meta" ]; then
            IFS='	' read -r RAW_LAST _sess_created <<EOF_SESS
$_sess_meta
EOF_SESS
            case "$RAW_LAST" in ''|*[!0-9]*) RAW_LAST=0 ;; esac
            case "$_sess_created" in ''|*[!0-9]*) _sess_created=0 ;; esac
            if [ "$RAW_LAST" -gt 0 ]; then
                LAST_ACTIVE="$RAW_LAST"
            else
                LAST_ACTIVE="$_sess_created"
            fi
        fi
    fi
    if [ "$LAST_ACTIVE" = "0" ]; then
        LAST_ACTIVE=$(awk -F: '/"last_active"/{gsub(/[^0-9]/,"",$2); print $2; exit}' "$SESS_FILE" 2>/dev/null)
        case "$LAST_ACTIVE" in ''|*[!0-9]*) LAST_ACTIVE=0 ;; esac
        RAW_LAST="$LAST_ACTIVE"
    fi

    IDLE_SEC=$((NOW - LAST_ACTIVE))
    if [ "$IDLE_SEC" -gt "$AUTH_IDLE_TIMEOUT" ]; then
        rm -f "$SESS_FILE"
        send_unauthorized
    fi

    # Throttle last_active rewrites to >= 60s to avoid write storms during polling
    if [ "$RAW_LAST" -eq 0 ] || [ "$IDLE_SEC" -ge 60 ] || [ "$IDLE_SEC" -lt 0 ]; then
        TMP_SESS="$SESS_DIR/.tmp_${AUTH_TOKEN}_$$"
        if command -v jq >/dev/null 2>&1; then
            _sess_um=$(umask); umask 077
            if jq --argjson now "$NOW" '.last_active = $now' "$SESS_FILE" > "$TMP_SESS" 2>/dev/null && [ -s "$TMP_SESS" ]; then
                chmod 600 "$TMP_SESS" 2>/dev/null || true
                mv -f "$TMP_SESS" "$SESS_FILE"
            else
                rm -f "$TMP_SESS"
            fi
            umask "$_sess_um"
        fi
    fi

    export CURRENT_AUTH_TOKEN="$AUTH_TOKEN"

    # Lightweight RAM-only WebUI API trace (max 24 KB, zero flash wear, secrets redacted)
    _api_ep="${SCRIPT_NAME:-${REQUEST_URI:-unknown}}"
    case "$_api_ep" in
        */status*|*/observatory*|*/home_view*) ;;
        *)
            _api_log="/tmp/maxnet_api_trace.log"
            _api_qs=$(printf '%s' "${QUERY_STRING:-}" | sed -E 's/(token|t|session|auth_token|password|passwd|pass|key|apikey|api_key|secret|psk|auth|authkey|auth_key|chat_id|cookie|uuid|bot_token|webhook|webhook_url|topic_url|private_key|preshared_key)=[^&]*/\1=[REDACTED]/gi')
            _api_umask=$(umask)
            umask 077
            {
                _api_lk="/tmp/.maxnet_api_trace.lock"
                if mkdir "$_api_lk" 2>/dev/null; then
                    _api_sz=$(wc -c < "$_api_log" 2>/dev/null || echo 0)
                    if [ "${_api_sz:-0}" -gt 24576 ] 2>/dev/null; then
                        tail -c 16384 "$_api_log" > "${_api_log}.t.$$" && chmod 600 "${_api_log}.t.$$" && mv -f "${_api_log}.t.$$" "$_api_log" || rm -f "${_api_log}.t.$$"
                    fi
                    rmdir "$_api_lk" 2>/dev/null || true
                fi
                printf '[%s] %s %s%s | ip=%s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "${REQUEST_METHOD:-GET}" "$_api_ep" "${_api_qs:+?$_api_qs}" "${REMOTE_ADDR:-local}" >> "$_api_log"
                chmod 600 "$_api_log" || true
            } 2>/dev/null || true
            umask "$_api_umask"
            ;;
    esac
    return 0
}

# Reject GET requests on state-changing CGI actions to stop cross-site GET CSRF
require_post_method() {
    if [ "${REQUEST_METHOD:-}" != "POST" ]; then
        printf "Status: 405 Method Not Allowed\r\n"
        printf "Content-Type: application/json\r\n"
        printf "Cache-Control: no-cache, no-store, must-revalidate\r\n\r\n"
        printf '{"status":"error","error":"Method Not Allowed","message":"POST required for state-changing action"}\n'
        exit 0
    fi
}

# Read HTTP POST body once without losing payload already consumed by require_auth.
read_post_body() {
    local max_len="${1:-65536}"
    if [ -n "${POST_DATA:-}" ]; then
        printf '%s' "$POST_DATA"
        return 0
    fi
    case "${CONTENT_LENGTH:-}" in
        ''|*[!0-9]*) return 1 ;;
    esac
    [ "$CONTENT_LENGTH" -gt 0 ] 2>/dev/null && [ "$CONTENT_LENGTH" -le "$max_len" ] 2>/dev/null || return 1
    POST_DATA=$(head -c "$CONTENT_LENGTH" 2>/dev/null)
    export POST_DATA
    printf '%s' "$POST_DATA"
}

get_internal_webhook_key() {
    local key_file="/tmp/.maxnet_internal_key"
    if [ ! -s "$key_file" ]; then
        local umask_old
        umask_old=$(umask)
        umask 077
        head -c 24 /dev/urandom 2>/dev/null | hexdump -ve '1/1 "%02x"' > "${key_file}.tmp.$$" 2>/dev/null
        [ -s "${key_file}.tmp.$$" ] && mv -f "${key_file}.tmp.$$" "$key_file" 2>/dev/null || rm -f "${key_file}.tmp.$$"
        chmod 600 "$key_file" 2>/dev/null || true
        umask "$umask_old"
    fi
    cat "$key_file" 2>/dev/null
}

is_trusted_internal_request() {
    # Direct CLI execution from local root script (not via uhttpd CGI)
    [ -z "${GATEWAY_INTERFACE:-}" ] && [ "$(id -u 2>/dev/null || echo 1)" = "0" ] && return 0
    # Loopback HTTP request carrying the root-only internal token and no proxy headers
    case "${REMOTE_ADDR:-}" in
        127.0.0.1|::1|::ffff:127.0.0.1) ;;
        *) return 1 ;;
    esac
    [ -n "${HTTP_X_REAL_IP:-}" ] || [ -n "${HTTP_X_FORWARDED_FOR:-}" ] && return 1
    local expected provided="${HTTP_X_MAXNET_INTERNAL:-}"
    if [ -z "$provided" ] && [ -n "${HTTP_AUTHORIZATION:-}" ]; then
        case "$HTTP_AUTHORIZATION" in
            Internal\ *) provided="${HTTP_AUTHORIZATION#Internal }" ;;
        esac
    fi
    [ -n "$provided" ] || return 1
    expected=$(cat /tmp/.maxnet_internal_key 2>/dev/null || true)
    [ -n "$expected" ] && [ "$provided" = "$expected" ]
}
