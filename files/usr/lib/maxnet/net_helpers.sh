#!/bin/sh
# Shared network inspection helpers for MAXNET CGI scripts and daemons.

get_runtime_lan_ip() {
    local ip
    ip=$(ip -4 a show dev br-lan 2>/dev/null | awk '/inet / {print $2; exit}' | cut -d/ -f1)
    [ -z "$ip" ] && ip=$(uci -q get network.lan.ipaddr 2>/dev/null | awk '{print $1}' | cut -d/ -f1)
    [ -z "$ip" ] && ip="10.0.0.1"
    printf '%s' "$ip"
}

get_runtime_lan_cidr() {
    local cidr ip
    cidr=$(ip -4 route show dev br-lan proto kernel scope link 2>/dev/null | awk '{print $1; exit}')
    if [ -n "$cidr" ]; then
        printf '%s' "$cidr"
        return 0
    fi
    ip=$(get_runtime_lan_ip)
    printf '%s.0/24' "${ip%.*}"
}

# Emit space-separated "<port_no>=<label>:<is_wifi>" pairs read dynamically from sysfs brport.
get_bridge_port_map() {
    local br="${1:-br-lan}" out="" p phex pdec ifname label is_wifi
    for p in "/sys/class/net/$br/brif"/*; do
        [ -r "$p/port_no" ] || continue
        phex=$(cat "$p/port_no" 2>/dev/null)
        pdec=$(printf '%d' "$phex" 2>/dev/null || echo "")
        [ -n "$pdec" ] || continue
        ifname=$(basename "$p")
        is_wifi=0
        case "$ifname" in
            lan[0-9]*)
                label="LAN_${ifname#lan}"
                ;;
            wan*)
                label="WAN_Port"
                ;;
            phy*|wlan*|ath*|wl*)
                label="WiFi"
                is_wifi=1
                ;;
            *)
                label="$ifname"
                ;;
        esac
        out="${out}${out:+ }${pdec}=${label}:${is_wifi}"
    done
    printf '%s' "$out"
}

# Keep /etc/hosts and avahi-daemon aligned with the active router role and runtime LAN IP.
sync_router_identity_hosts() {
    local mode host h_lower lan_ip
    mode=$(uci -q get maxnet_mesh.local.mode 2>/dev/null || echo "router")
    [ -n "$mode" ] || mode="router"
    host=$(uci -q get system.@system[0].hostname 2>/dev/null || cat /proc/sys/kernel/hostname 2>/dev/null || echo "MAXNET")
    host=$(printf '%s' "$host" | tr -cd 'a-zA-Z0-9.-')
    [ -n "$host" ] || host="MAXNET"
    h_lower=$(printf '%s' "$host" | tr 'A-Z' 'a-z')
    lan_ip=$(get_runtime_lan_ip 2>/dev/null || echo "10.0.0.1")

    awk -v hl="$h_lower" '
        /^127\.0\.0\.1[[:space:]]/ || /^::1[[:space:]]/ || /^ff02::/ { print; next }
        {
            low = tolower($0)
            if (low ~ /(maxnet\.lan|maxnet\.local|maxnet-gateway|smb\.lan|smb\.local|disk\.lan|disk\.local)/) next
            if (hl != "" && index(low, " " hl ".lan") > 0) next
            if (NF >= 2) print
        }
    ' /etc/hosts 2>/dev/null > /tmp/hosts.maxnet.tmp || true
    if ! grep -q '^127\.0\.0\.1' /tmp/hosts.maxnet.tmp 2>/dev/null; then
        printf '127.0.0.1 localhost\n::1 localhost ip6-localhost ip6-loopback\nff02::1 ip6-allnodes\nff02::2 ip6-allrouters\n' > /tmp/hosts.maxnet.tmp
    fi

    if [ "$mode" = "router" ] || [ "$mode" = "wisp" ]; then
        if [ "$h_lower" = "maxnet" ]; then
            printf '%s maxnet.lan %s maxnet smb.lan disk.lan\n' "$lan_ip" "$host" >> /tmp/hosts.maxnet.tmp
        else
            printf '%s %s.lan %s maxnet.lan maxnet smb.lan disk.lan\n' "$lan_ip" "$h_lower" "$host" >> /tmp/hosts.maxnet.tmp
        fi
    elif [ "$(uci -q get network.lan.proto 2>/dev/null)" = "static" ] && [ -n "$lan_ip" ]; then
        printf '%s %s.lan %s\n' "$lan_ip" "$h_lower" "$host" >> /tmp/hosts.maxnet.tmp
    fi
    mv -f /tmp/hosts.maxnet.tmp /etc/hosts 2>/dev/null || true

    rm -f /etc/avahi/hosts 2>/dev/null || true
    if [ -f /etc/avahi/avahi-daemon.conf ]; then
        awk -v h="$host" '
            BEGIN { saw_host = 0; saw_allow = 0; in_srv = 0 }
            /^\[server\]/ { in_srv = 1; print; next }
            /^\[/ {
                if (in_srv && !saw_host) { print "host-name=" h; saw_host = 1 }
                if (in_srv && !saw_allow) { print "allow-interfaces=br-lan"; saw_allow = 1 }
                in_srv = 0
                print
                next
            }
            in_srv && /^host-name=/ { print "host-name=" h; saw_host = 1; next }
            in_srv && /^(allow-interfaces=|#allow-interfaces=)/ { print "allow-interfaces=br-lan"; saw_allow = 1; next }
            { print }
            END {
                if (in_srv && !saw_host) print "host-name=" h
                if (in_srv && !saw_allow) print "allow-interfaces=br-lan"
            }
        ' /etc/avahi/avahi-daemon.conf > /tmp/avahi.conf.tmp 2>/dev/null && mv -f /tmp/avahi.conf.tmp /etc/avahi/avahi-daemon.conf 2>/dev/null || true
    fi

    killall -HUP dnsmasq 2>/dev/null || true
    if [ -x /etc/init.d/avahi-daemon ]; then
        /etc/init.d/avahi-daemon restart >/dev/null 2>&1 || /etc/init.d/avahi-daemon reload >/dev/null 2>&1 || true
    fi
}
