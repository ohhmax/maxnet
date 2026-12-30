#!/bin/sh
# ==============================================================================
# MAXNET Router OS — tailscale_funnel
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Shared Tailscale Funnel controller for /cgi-bin/tailscale, /etc/init.d/tailscale, and /cgi-bin/device.

TS_FUNNEL_CONF="/etc/tailscale_funnel.json"
TS_SOCK="/var/run/tailscale/tailscaled.sock"
TS_FUNNEL_ERR=""

ts_funnel_default_storage_port() {
    local p
    p=$(jq -r '.port // 5000' /etc/dufs.json 2>/dev/null || echo 5000)
    case "$p" in ''|*[!0-9]*) p=5000 ;; esac
    [ "$p" -ge 1 ] 2>/dev/null && [ "$p" -le 65535 ] 2>/dev/null || p=5000
    printf '%s' "$p"
}

ts_funnel_default_lan_ip() {
    local ip=""
    [ -r /usr/lib/maxnet/net_helpers.sh ] && {
        type get_runtime_lan_ip >/dev/null 2>&1 || . /usr/lib/maxnet/net_helpers.sh 2>/dev/null || true
        ip=$(get_runtime_lan_ip 2>/dev/null || true)
    }
    [ -n "$ip" ] || ip="127.0.0.1"
    printf '%s' "$ip"
}

ts_funnel_read_conf() {
    local def_ip raw
    def_ip=$(ts_funnel_default_lan_ip)
    if [ -s "$TS_FUNNEL_CONF" ]; then
        raw=$(cat "$TS_FUNNEL_CONF" 2>/dev/null)
        if printf '%s' "$raw" | jq -e 'type == "object"' >/dev/null 2>&1; then
            printf '%s' "$raw" | jq -cn --arg dip "$def_ip" --slurpfile c "$TS_FUNNEL_CONF" '
                ($c[0] // {}) as $o |
                ($o.custom_port == true) as $cp |
                ($o.custom_lan == true) as $cl |
                (($o.mode // "https") |
                  if . == "custom_http" or . == "http" then "http"
                  elif . == "custom_tcp" or . == "tcp" then "tcp"
                  else "https" end) as $m |
                {
                    enabled: ($o.enabled == true),
                    mode: $m,
                    custom_port: $cp,
                    https_port: (if $cp then (($o.https_port // "443") | tostring) else "443" end),
                    custom_lan: $cl,
                    target_host: (if $cl and (($o.target_host // "") != "") then $o.target_host else $dip end),
                    target_port: (if (($o.target_port // 0) | tonumber? // 0) > 0 then ($o.target_port | tonumber)
                                  elif $m == "http" then 80
                                  else 443 end),
                    router_ip: $dip
                }'
            return 0
        fi
    fi
    jq -cn --arg dip "$def_ip" '{enabled:false, mode:"https", custom_port:false, https_port:"443", custom_lan:false, target_host:$dip, target_port:443, router_ip:$dip}'
}

ts_funnel_host_fmt() {
    local h="$1"
    case "$h" in
        *:*)
            case "$h" in \[*\]) printf '%s' "$h" ;; *) printf '[%s]' "$h" ;; esac
            ;;
        *) printf '%s' "$h" ;;
    esac
}

ts_funnel_public_url() {
    local dns="$1" en="$2" mode="$3" port="$4" hp=""
    dns=$(printf '%s' "$dns" | sed 's/\.$//')
    [ "$en" = "true" ] && [ -n "$dns" ] || { printf ''; return 0; }
    [ "$port" = "443" ] && hp="$dns" || hp="${dns}:${port}"
    case "$mode" in
        tcp|custom_tcp) printf 'tcp://%s:%s' "$dns" "$port" ;;
        *) printf 'https://%s/' "$hp" ;;
    esac
}

ts_funnel_dufs_info() {
    # Sets globals: _dufs_p, _dufs_bp, _dufs_open (1 if open/no-auth, 0 otherwise)
    local dconf="/etc/dufs.json" d_open d_has d_u d_p
    [ ! -s "$dconf" ] && [ -s /etc/maxnet_dufs.json ] && dconf="/etc/maxnet_dufs.json"
    _dufs_p=5000
    _dufs_open=0
    if [ -s "$dconf" ] && command -v jq >/dev/null 2>&1; then
        _dufs_p=$(jq -r '.port // 5000' "$dconf" 2>/dev/null || echo 5000)
        d_open=$(jq -r 'if .allow_open == true then "true" else "false" end' "$dconf" 2>/dev/null || echo false)
        d_has=$(jq -r 'if has("has_auth") and .has_auth == false then "false" else "true" end' "$dconf" 2>/dev/null || echo true)
        d_u=$(jq -r '.user // ""' "$dconf" 2>/dev/null || echo "")
        d_p=$(jq -r '.pass // ""' "$dconf" 2>/dev/null || echo "")
        if [ "$d_open" = "true" ] || [ "$d_has" = "false" ] || [ -z "$d_u" ] || [ -z "$d_p" ]; then
            _dufs_open=1
        fi
    fi
    case "$_dufs_p" in ''|*[!0-9]*) _dufs_p=5000 ;; esac
    [ "$_dufs_p" -ge 1 ] 2>/dev/null && [ "$_dufs_p" -le 65535 ] 2>/dev/null || _dufs_p=5000
    _dufs_bp=$((_dufs_p + 1))
}

ts_funnel_expand_v6() {
    printf '%s\n' "$1" | awk '
        function hex2dec(h,   i, d, c, idx) {
            d = 0
            for (i = 1; i <= length(h); i++) {
                c = substr(h, i, 1)
                idx = index("0123456789abcdef", c)
                if (idx == 0) return -1
                d = d * 16 + (idx - 1)
            }
            return d
        }
        function expand(s,   a, b, l, r, nl, nr, i, n, tail, oct, out, res) {
            if (s == "" || s ~ /[^0-9a-f:.]/ || index(s, ":::") > 0) return ""
            if (index(s, "::") > 0) {
                i = index(s, "::"); l = substr(s, 1, i - 1); r = substr(s, i + 2)
                if (index(r, "::") > 0) return ""
                nl = (l == "") ? 0 : split(l, a, ":"); nr = (r == "") ? 0 : split(r, b, ":")
            } else { nl = split(s, a, ":"); nr = 0 }
            n = 0; for (i = 1; i <= nl; i++) out[++n] = a[i]
            if (nr > 0 && index(b[nr], ".") > 0) {
                tail = b[nr]; nr--
                if (split(tail, oct, ".") != 4) return ""
                for (i = 1; i <= 4; i++) if (oct[i] !~ /^[0-9]+$/ || oct[i] + 0 > 255) return ""
                b[++nr] = sprintf("%04x", oct[1] * 256 + oct[2]); b[++nr] = sprintf("%04x", oct[3] * 256 + oct[4])
            } else if (nr == 0 && n > 0 && index(out[n], ".") > 0) {
                tail = out[n]; n--
                if (split(tail, oct, ".") != 4) return ""
                for (i = 1; i <= 4; i++) if (oct[i] !~ /^[0-9]+$/ || oct[i] + 0 > 255) return ""
                out[++n] = sprintf("%04x", oct[1] * 256 + oct[2]); out[++n] = sprintf("%04x", oct[3] * 256 + oct[4])
            }
            if (index(s, "::") > 0) { if (n + nr >= 8) return ""; while (n + nr < 8) out[++n] = "0000" }
            for (i = 1; i <= nr; i++) out[++n] = b[i]
            if (n != 8) return ""
            res = ""
            for (i = 1; i <= 8; i++) {
                if (length(out[i]) < 1 || length(out[i]) > 4 || out[i] ~ /[^0-9a-f]/) return ""
                while (length(out[i]) < 4) out[i] = "0" out[i]
                res = (i == 1) ? out[i] : res ":" out[i]
            }
            return res
        }
        {
            e = expand($0)
            if (e == "") { print "bad"; exit }
            print e
        }
    '
}

ts_funnel_local_addrs() {
    local lip a exp
    lip=$(ts_funnel_default_lan_ip)
    [ -n "$lip" ] && printf '%s\n' "$(printf '%s' "$lip" | tr 'A-Z' 'a-z')"
    if command -v ip >/dev/null 2>&1; then
        for a in $(ip addr show 2>/dev/null | awk '/inet6? /{addr=$2; sub(/\/.*/,"",addr); sub(/%.*/,"",addr); print tolower(addr)}'); do
            printf '%s\n' "$a"
            case "$a" in
                *:*)
                    exp=$(ts_funnel_expand_v6 "$a")
                    [ "$exp" != "bad" ] && [ -n "$exp" ] && printf '%s\n' "$exp"
                    ;;
            esac
        done
    fi
}

ts_funnel_classify_ip() {
    # Echoes: block | local | public
    local ip="$1" local_addrs="$2" exp mapped_v4 la
    ip=$(printf '%s' "$ip" | tr 'A-Z' 'a-z' | tr -d '[]')
    ip="${ip%%%*}"
    case "$ip" in
        0.*|169.254.*) printf 'block'; return 0 ;;
        127.*|100.6[4-9].*|100.[7-9][0-9].*|100.1[01][0-9].*|100.12[0-7].*) printf 'local'; return 0 ;;
        *:*)
            exp=$(ts_funnel_expand_v6 "$ip")
            case "$exp" in
                ''|bad|0000:0000:0000:0000:0000:0000:0000:0000) printf 'block'; return 0 ;;
                0000:0000:0000:0000:0000:ffff:*)
                    mapped_v4=$(printf '%s\n' "$exp" | awk -F: '
                        function h(s,   i, d, c) { d=0; for(i=1;i<=length(s);i++){c=substr(s,i,1); d=d*16+index("0123456789abcdef",c)-1}; return d }
                        { hi=h($7); lo=h($8); printf "%d.%d.%d.%d", int(hi/256), hi%256, int(lo/256), lo%256 }
                    ')
                    ts_funnel_classify_ip "$mapped_v4" "$local_addrs"
                    return 0
                    ;;
                0000:0000:0000:0000:0000:0000:*|f[cd]*|fe[89ab]*) printf 'local'; return 0 ;;
            esac
            for la in $local_addrs; do
                [ "$exp" = "$la" ] && { printf 'local'; return 0; }
            done
            printf 'public'
            return 0
            ;;
    esac
    for la in $local_addrs; do
        [ "$ip" = "$la" ] && { printf 'local'; return 0; }
    done
    printf 'public'
}

ts_funnel_resolve_host_ips() {
    local host="$1"
    host=$(printf '%s' "$host" | tr 'A-Z' 'a-z')
    if [ -r /etc/hosts ]; then
        awk -v h="$host" '
            /^[[:space:]]*#/ || NF < 2 { next }
            {
                for (i = 2; i <= NF; i++) {
                    if (tolower($i) == h) { print tolower($1); break }
                }
            }
        ' /etc/hosts 2>/dev/null
    fi
    if command -v nslookup >/dev/null 2>&1; then
        timeout 2 nslookup "$host" 2>/dev/null | awk '
            /^Name:/ { ans=1; next }
            ans && /^Address/ {
                for (i = 2; i <= NF; i++) {
                    if (i == 2 && $i ~ /^[0-9]+:$/) continue
                    tok = $i
                    sub(/#.*/, "", tok)
                    if ((tok ~ /\./ || tok ~ /:/) && tok ~ /^[0-9a-fA-F.:]+$/ && tok !~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+:[0-9]+$/) {
                        print tolower(tok)
                    }
                }
            }
        '
    fi
}

ts_funnel_validate_target() {
    local thost="$1" tport="$2" mode="${3:-https}"
    local _dufs_p=5000 _dufs_bp=5001 _dufs_open=0
    local _th_norm _oct_ok _is_local=0 _is_lit_ip=0 _local_addrs _cls _rips _rip _is_restricted=0 _rh=""
    TS_FUNNEL_ERR=""
    case "$thost" in
        ''|*[!A-Za-z0-9.:_-]*) TS_FUNNEL_ERR="Invalid target host address."; return 1 ;;
    esac
    tport=$(printf '%s' "$tport" | sed 's/^0*//')
    case "$tport" in
        ''|*[!0-9]*) TS_FUNNEL_ERR="Invalid target port (must be 1-65535)."; return 1 ;;
    esac
    [ "$tport" -ge 1 ] && [ "$tport" -le 65535 ] || { TS_FUNNEL_ERR="Target port out of range (1-65535)."; return 1; }

    ts_funnel_dufs_info
    _th_norm=$(printf '%s' "$thost" | tr 'A-Z' 'a-z' | tr -d '[]')
    _th_norm="${_th_norm%.}"
    [ -n "$_th_norm" ] || { TS_FUNNEL_ERR="Invalid target host address."; return 1; }

    if printf '%s' "$_th_norm" | grep -Eq '^[0-9a-fx.]+$'; then
        if printf '%s' "$_th_norm" | grep -Eq '^[0-9]+$|^0[0-9x]|\.(0[0-9]|0x)'; then
            TS_FUNNEL_ERR="Non-canonical numeric host address blocked."
            return 1
        fi
        if printf '%s' "$_th_norm" | grep -Eq '^[0-9.]+$'; then
            _oct_ok=$(printf '%s' "$_th_norm" | awk -F. 'NF==4 && $1<=255 && $2<=255 && $3<=255 && $4<=255 {print 1}')
            [ "$_oct_ok" = "1" ] || { TS_FUNNEL_ERR="Invalid IPv4 target host address."; return 1; }
            _is_lit_ip=1
        fi
    fi
    case "$_th_norm" in *:*) _is_lit_ip=1 ;; esac

    case "$tport" in
        7681|7682|8080|5001|5037|15600|5354|"$_dufs_bp") _is_restricted=1 ;;
    esac
    case "$mode" in
        tcp|custom_tcp)
            [ "$tport" = "22" ] && _is_restricted=1
            [ "$_dufs_open" -eq 1 ] && [ "$tport" = "$_dufs_p" ] && _is_restricted=1
            ;;
    esac

    _local_addrs=$(ts_funnel_local_addrs)
    if [ "$_is_lit_ip" -eq 1 ]; then
        _cls=$(ts_funnel_classify_ip "$_th_norm" "$_local_addrs")
        if [ "$_cls" = "block" ]; then
            TS_FUNNEL_ERR="Blocked target host address."
            return 1
        fi
        [ "$_cls" = "local" ] && _is_local=1
    else
        command -v uci >/dev/null 2>&1 && _rh=$(uci -q get system.@system[0].hostname 2>/dev/null | tr 'A-Z' 'a-z' || true)
        case "$_th_norm" in
            localhost|*.localhost|maxnet.lan|*.maxnet.lan|maxnet.local|*.maxnet.local) _is_local=1 ;;
        esac
        if [ -n "$_rh" ]; then
            case "$_th_norm" in
                "$_rh"|"$_rh.lan"|"$_rh.local") _is_local=1 ;;
            esac
        fi
        _rips=$(ts_funnel_resolve_host_ips "$_th_norm")
        if [ -n "$_rips" ]; then
            for _rip in $_rips; do
                _cls=$(ts_funnel_classify_ip "$_rip" "$_local_addrs")
                if [ "$_cls" = "block" ]; then
                    TS_FUNNEL_ERR="Target hostname resolves to a blocked address."
                    return 1
                fi
                [ "$_cls" = "local" ] && _is_local=1
            done
        elif [ "$_is_restricted" -eq 1 ]; then
            TS_FUNNEL_ERR="Cannot verify target hostname for restricted port; blocked (fail closed)."
            return 1
        fi
    fi

    if [ "$_is_local" -eq 1 ]; then
        case "$tport" in
            7681|7682|8080|5001|5037|15600|5354|"$_dufs_bp")
                TS_FUNNEL_ERR="Exposing internal router service ports via Funnel is blocked."
                return 1
                ;;
        esac
        case "$mode" in
            tcp|custom_tcp)
                if [ "$tport" = "22" ]; then
                    TS_FUNNEL_ERR="Exposing SSH port 22 via TCP Funnel is blocked."
                    return 1
                fi
                if [ "$_dufs_open" -eq 1 ] && [ "$tport" = "$_dufs_p" ]; then
                    TS_FUNNEL_ERR="Exposing Personal Cloud storage via TCP Funnel while open/unauthenticated is blocked."
                    return 1
                fi
                ;;
        esac
    fi
    return 0
}

apply_tailscale_funnel() {
    TS_FUNNEL_ERR=""
    local cfg en mode port thost tport st_json bstate online acl_ok host_fmt out="" rc=0
    cfg=$(ts_funnel_read_conf)
    en=$(printf '%s' "$cfg" | jq -r '.enabled')
    mode=$(printf '%s' "$cfg" | jq -r '.mode')
    port=$(printf '%s' "$cfg" | jq -r '.https_port')
    thost=$(printf '%s' "$cfg" | jq -r '.target_host')
    tport=$(printf '%s' "$cfg" | jq -r '.target_port')

    [ -S "$TS_SOCK" ] || {
        [ "$en" != "true" ] && return 0
        TS_FUNNEL_ERR="Tailscale daemon is not running."
        return 1
    }

    if [ "$en" != "true" ]; then
        timeout 6 tailscale funnel reset >/dev/null 2>&1 || true
        return 0
    fi

    case "$port" in
        443|8443|10000) ;;
        *) TS_FUNNEL_ERR="Tailscale Funnel only supports public ports 443, 8443, or 10000."; return 1 ;;
    esac
    case "$mode" in
        https|http|tcp|custom_https|custom_http|custom_tcp|full_storage|shares_only) ;;
        *) TS_FUNNEL_ERR="Unsupported protocol mode."; return 1 ;;
    esac
    ts_funnel_validate_target "$thost" "$tport" "$mode" || return 1

    st_json=$(curl -s --max-time 2 --unix-socket "$TS_SOCK" http://local-tailscaled.sock/localapi/v0/status 2>/dev/null || true)
    bstate=$(printf '%s' "$st_json" | jq -r '.BackendState // ""' 2>/dev/null)
    online=$(printf '%s' "$st_json" | jq -r '.Self.Online // false' 2>/dev/null)
    acl_ok=$(printf '%s' "$st_json" | jq -r '((.Self.CapMap // {}) | has("funnel"))' 2>/dev/null || echo false)
    if [ "$bstate" != "Running" ] || [ "$online" != "true" ]; then
        TS_FUNNEL_ERR="Tailscale must be connected and online before enabling Funnel."
        return 1
    fi
    if [ "$acl_ok" != "true" ]; then
        TS_FUNNEL_ERR="Funnel ACL capability is not enabled on this tailnet (add funnel nodeAttr in Tailscale Admin -> Access Controls)."
        return 1
    fi

    host_fmt=$(ts_funnel_host_fmt "$thost")
    timeout 6 tailscale funnel reset >/dev/null 2>&1 || true
    case "$mode" in
        http|custom_http)
            out=$(timeout 10 tailscale funnel --bg "--https=${port}" "http://${host_fmt}:${tport}" 2>&1)
            rc=$?
            ;;
        tcp|custom_tcp)
            out=$(timeout 10 tailscale funnel --bg "--tcp=${port}" "tcp://${host_fmt}:${tport}" 2>&1)
            rc=$?
            ;;
        *)
            out=$(timeout 10 tailscale funnel --bg "--https=${port}" "https+insecure://${host_fmt}:${tport}" 2>&1)
            rc=$?
            ;;
    esac
    if [ "$rc" -ne 0 ]; then
        if [ "$rc" -eq 124 ] || [ "$rc" -eq 143 ]; then
            TS_FUNNEL_ERR="Tailscale Funnel timed out talking to daemon."
        else
            TS_FUNNEL_ERR=$(printf '%s' "$out" | tr '\r\n' ' ' | head -c 260)
        fi
        [ -n "$TS_FUNNEL_ERR" ] || TS_FUNNEL_ERR="tailscale funnel command failed."
        return 1
    fi
    if [ "$mode" != "tcp" ] && [ "$mode" != "custom_tcp" ]; then
        local dns_warm
        dns_warm=$(printf '%s' "$st_json" | jq -r '.Self.DNSName // ""' 2>/dev/null | sed 's/\.$//')
        [ -n "$dns_warm" ] && timeout 15 tailscale cert --cert-file - --key-file - "$dns_warm" >/dev/null 2>&1 </dev/null &
    fi
    return 0
}

emit_tailscale_funnel_json() {
    local pre_st="${1:-}"
    local cfg st_json="{}" sc_json="null"
    cfg=$(ts_funnel_read_conf)
    if [ -S "$TS_SOCK" ] && [ "$pre_st" != "__OFFLINE__" ]; then
        st_json="$pre_st"
        [ -n "$st_json" ] || st_json=$(curl -s --max-time 2 --unix-socket "$TS_SOCK" http://local-tailscaled.sock/localapi/v0/status 2>/dev/null || echo '{}')
        sc_json=$(curl -s --max-time 2 --unix-socket "$TS_SOCK" http://local-tailscaled.sock/localapi/v0/serve-config 2>/dev/null || echo 'null')
    fi
    printf '%s' "$st_json" | jq -e 'type == "object"' >/dev/null 2>&1 || st_json="{}"
    printf '%s' "$sc_json" | jq -e 'type == "object"' >/dev/null 2>&1 || sc_json="null"
    jq -cn --argjson cfg "$cfg" --argjson st "$st_json" --argjson sc "$sc_json" --arg err "$TS_FUNNEL_ERR" '
        (($st.Self.DNSName // "") | rtrimstr(".")) as $dns |
        (($st.CurrentTailnet.MagicDNSSuffix // "") | ltrimstr(".") | rtrimstr(".")) as $magic |
        (if ($dns | contains(".")) then ($dns | split(".")[0]) else ($st.Self.HostName // "") end) as $sub |
        (if ($dns | contains(".")) then ("." + ($dns | split(".")[1:] | join("."))) elif ($magic != "") then ("." + $magic) else "" end) as $dom_suffix |
        ((($st.Self.CapMap // {}) | has("funnel"))) as $acl_ok |
        ($cfg.https_port // "443") as $port |
        ($cfg.mode // "https") as $mode |
        (($dns != "") and ($sc != null) and (($sc.AllowFunnel // {})[($dns + ":" + $port)] == true)) as $active |
        (if $active and $dns != "" then
            (if ($mode == "tcp" or $mode == "custom_tcp") then ("tcp://" + $dns + ":" + $port)
             elif $port == "443" then ("https://" + $dns + "/")
             else ("https://" + $dns + ":" + $port + "/") end)
         else "" end) as $pub_url |
        {
            enabled: ($cfg.enabled == true),
            active: $active,
            acl_capable: $acl_ok,
            mode: $mode,
            custom_port: ($cfg.custom_port == true),
            https_port: $port,
            custom_lan: ($cfg.custom_lan == true),
            target_host: ($cfg.target_host // ""),
            target_port: ($cfg.target_port // 443),
            router_ip: ($cfg.router_ip // ""),
            dns_name: $dns,
            subdomain: $sub,
            domain_suffix: $dom_suffix,
            public_url: $pub_url,
            error: $err
        }'
}

emit_tailscale_funnel_active_only() {
    [ -s "$TS_FUNNEL_CONF" ] || { echo '{"active":false,"public_url":""}'; return 0; }
    local en
    en=$(jq -r '.enabled // false' "$TS_FUNNEL_CONF" 2>/dev/null || echo false)
    [ "$en" = "true" ] || { echo '{"active":false,"public_url":""}'; return 0; }
    emit_tailscale_funnel_json | jq -cn --slurpfile f /dev/stdin '{active:($f[0].active // false), public_url:($f[0].public_url // "")}' 2>/dev/null || echo '{"active":false,"public_url":""}'
}
