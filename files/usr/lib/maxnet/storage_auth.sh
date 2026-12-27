#!/bin/sh
# ==============================================================================
# MAXNET Router OS — storage_auth
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# MAXNET Storage Security & Default Credential Manager
# Generates a per-device random default password (stored 0600) so Dufs (:5000)
# and Samba (SMB) go live automatically AND securely on USB drive plug-in.

STORAGE_KEY_FILE="/etc/maxnet_storage.key"
DUFS_CONF_FILE="/etc/dufs.json"
DEFAULT_STORAGE_USER="maxnet"

generate_storage_secret() {
    local secret="" attempts=0
    while [ "${#secret}" -lt 12 ] && [ "$attempts" -lt 8 ]; do
        secret=$(dd if=/dev/urandom bs=128 count=1 2>/dev/null | tr -dc 'A-HJ-NP-Za-km-z2-9' | cut -c1-12)
        attempts=$((attempts + 1))
    done
    [ "${#secret}" -ge 12 ] || return 1
    printf '%s' "$secret"
}

get_or_init_storage_key() {
    local cur=""
    if [ -s "$STORAGE_KEY_FILE" ]; then
        cur=$(tr -d '\r\n' < "$STORAGE_KEY_FILE" 2>/dev/null)
    fi
    if [ -z "$cur" ]; then
        cur=$(generate_storage_secret) || return 1
        umask 077
        printf '%s\n' "$cur" > "$STORAGE_KEY_FILE"
        chmod 600 "$STORAGE_KEY_FILE" 2>/dev/null || true
    fi
    printf '%s' "$cur"
}

ensure_storage_system_user() {
    local uname="${1:-$DEFAULT_STORAGE_USER}"
    [ -n "$uname" ] || uname="$DEFAULT_STORAGE_USER"
    case "$uname" in
        ''|[!a-z_]*|*[!a-z0-9_-]*) return 1 ;;
    esac
    [ "${#uname}" -le 32 ] || return 1
    if ! grep -qF "${uname}:" /etc/passwd 2>/dev/null || ! grep -q "^${uname}:" /etc/passwd 2>/dev/null; then
        echo "${uname}:x:1000:1000:MAXNET Storage:/mnt/pendrive:/bin/false" >> /etc/passwd
    fi
}

ensure_storage_default_credentials() {
    local def_pass dufs_u dufs_p dufs_open cur_smb_u has_smb_pw=0

    def_pass=$(get_or_init_storage_key) || return 1
    ensure_storage_system_user "$DEFAULT_STORAGE_USER" || return 1

    # 1. Initialize /etc/dufs.json if missing or unauthenticated (unless admin explicitly allowed open access)
    if [ ! -f "$DUFS_CONF_FILE" ] || ! jq -e 'type=="object"' "$DUFS_CONF_FILE" >/dev/null 2>&1; then
        (umask 077 && jq -cn \
            --arg u "$DEFAULT_STORAGE_USER" \
            --arg p "$def_pass" \
            '{status:"ok",enabled:true,port:5000,path:"/mnt/storage",allow_upload:true,allow_delete:true,user:$u,pass:$p,has_auth:true,allow_open:false,manual_disabled:false}' \
            > "${DUFS_CONF_FILE}.tmp.$$" && chmod 600 "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && mv -f "${DUFS_CONF_FILE}.tmp.$$" "$DUFS_CONF_FILE")
    else
        dufs_u=$(jq -r '.user // ""' "$DUFS_CONF_FILE" 2>/dev/null)
        dufs_p=$(jq -r '.pass // ""' "$DUFS_CONF_FILE" 2>/dev/null)
        dufs_open=$(jq -r 'if .allow_open == true then "true" else "false" end' "$DUFS_CONF_FILE" 2>/dev/null)
        if [ "$dufs_open" != "true" ] && { [ -z "$dufs_u" ] || [ -z "$dufs_p" ]; }; then
            [ -n "$dufs_u" ] || dufs_u="$DEFAULT_STORAGE_USER"
            (umask 077 && jq --arg u "$dufs_u" --arg p "$def_pass" \
                '. + {user:$u, pass:$p, has_auth:true, allow_open:false}' \
                "$DUFS_CONF_FILE" > "${DUFS_CONF_FILE}.tmp.$$" && chmod 600 "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && mv -f "${DUFS_CONF_FILE}.tmp.$$" "$DUFS_CONF_FILE")
        fi
    fi

    # 2. Initialize Samba credentials safely if smbpasswd has no active hash for the configured user
    cur_smb_u=$(uci -q get samba4.pendrive.users 2>/dev/null || true)
    if [ -n "$cur_smb_u" ] && [ -s /etc/samba/smbpasswd ] && grep -q "^${cur_smb_u}:" /etc/samba/smbpasswd 2>/dev/null; then
        has_smb_pw=1
    fi

    if [ "$has_smb_pw" -eq 0 ]; then
        ensure_storage_system_user "$DEFAULT_STORAGE_USER"
        mkdir -p /etc/samba 2>/dev/null || true
        if command -v smbpasswd >/dev/null 2>&1; then
            printf '%s\n%s\n' "$def_pass" "$def_pass" | smbpasswd -s -a "$DEFAULT_STORAGE_USER" >/dev/null 2>&1 || true
        fi
        uci -q set samba4.pendrive.users="$DEFAULT_STORAGE_USER"
        uci -q set samba4.pendrive.guest_ok="no"
        uci -q set samba4.pendrive.force_root="1"
        uci commit samba4 2>/dev/null || true
    else
        [ "$(uci -q get samba4.pendrive.force_root 2>/dev/null || echo 0)" = "1" ] || {
            uci -q set samba4.pendrive.force_root="1"
            uci commit samba4 2>/dev/null || true
        }
    fi
}

sync_storage_credentials() {
    local uname="${1:-$DEFAULT_STORAGE_USER}" upass="$2" is_custom="${3:-1}" skip_dufs_restart="${4:-0}"
    local qt smb_en dufs_en
    [ -n "$uname" ] || uname="$DEFAULT_STORAGE_USER"
    [ -n "$upass" ] || return 1

    ensure_storage_system_user "$uname"
    mkdir -p /etc/samba 2>/dev/null || true
    if command -v smbpasswd >/dev/null 2>&1; then
        printf '%s\n%s\n' "$upass" "$upass" | smbpasswd -s -a "$uname" >/dev/null 2>&1 || true
    fi
    uci -q set samba4.pendrive.users="$uname"
    uci -q set samba4.pendrive.guest_ok="no"
    uci -q set samba4.pendrive.force_root="1"
    uci commit samba4 2>/dev/null || true

    printf '%s\n' "$is_custom" > /etc/maxnet_smb_custom 2>/dev/null || true
    (umask 077 && jq -cn --arg u "$uname" --arg p "$upass" --argjson custom "$([ "$is_custom" = "1" ] && echo true || echo false)" \
        '{username:$u,password:$p,custom:$custom}' > "/etc/maxnet_smb.json.tmp.$$" 2>/dev/null && \
        chmod 600 "/etc/maxnet_smb.json.tmp.$$" 2>/dev/null && mv -f "/etc/maxnet_smb.json.tmp.$$" /etc/maxnet_smb.json 2>/dev/null) || true

    qt=$(head -c 16 /dev/urandom 2>/dev/null | hexdump -v -e '/1 "%02x"' 2>/dev/null || cat /proc/sys/kernel/random/uuid 2>/dev/null | tr -d '-')
    if [ ! -f "$DUFS_CONF_FILE" ] || ! jq -e 'type=="object"' "$DUFS_CONF_FILE" >/dev/null 2>&1; then
        (umask 077 && jq -cn --arg u "$uname" --arg p "$upass" --arg qt "$qt" \
            '{status:"ok",enabled:true,port:5000,path:"/mnt/storage",allow_upload:true,allow_delete:true,user:$u,pass:$p,quick_token:$qt,has_auth:true,allow_open:false,manual_disabled:false}' \
            > "${DUFS_CONF_FILE}.tmp.$$" && chmod 600 "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && mv -f "${DUFS_CONF_FILE}.tmp.$$" "$DUFS_CONF_FILE")
    else
        (umask 077 && jq --arg u "$uname" --arg p "$upass" --arg qt "$qt" \
            '. + {user:$u,pass:$p,quick_token:$qt,has_auth:true,allow_open:false}' "$DUFS_CONF_FILE" \
            > "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && chmod 600 "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && mv -f "${DUFS_CONF_FILE}.tmp.$$" "$DUFS_CONF_FILE")
    fi

    [ -x /usr/bin/maxnet_storage_manager.sh ] && /usr/bin/maxnet_storage_manager.sh --update >/dev/null 2>&1 || true
    smb_en=$(uci -q get samba4.@samba[0].enabled 2>/dev/null || echo "0")
    if [ "$smb_en" = "1" ] && [ -x /etc/init.d/samba4 ]; then
        /etc/init.d/samba4 restart >/dev/null 2>&1 || /etc/init.d/samba4 start >/dev/null 2>&1 || true
    fi
    if [ "$skip_dufs_restart" != "1" ] && [ -x /etc/init.d/dufs ]; then
        dufs_en=$(jq -r 'if .enabled == true then "true" else "false" end' "$DUFS_CONF_FILE" 2>/dev/null || echo "false")
        [ "$dufs_en" = "true" ] && /etc/init.d/dufs restart >/dev/null 2>&1 || true
    fi
    return 0
}

sync_storage_guest() {
    local req="${1:-false}" guest_ok="no" allow_open="false" u_cur p_cur has_auth="false"
    case "$req" in
        true|1|yes) guest_ok="yes"; allow_open="true" ;;
        *) guest_ok="no"; allow_open="false" ;;
    esac

    uci -q set samba4.pendrive.guest_ok="$guest_ok"
    uci commit samba4 2>/dev/null || true

    if [ -f "$DUFS_CONF_FILE" ] && jq -e 'type=="object"' "$DUFS_CONF_FILE" >/dev/null 2>&1; then
        u_cur=$(jq -r '.user // ""' "$DUFS_CONF_FILE" 2>/dev/null || echo "")
        p_cur=$(jq -r '.pass // ""' "$DUFS_CONF_FILE" 2>/dev/null || echo "")
        [ -n "$u_cur" ] && [ -n "$p_cur" ] && has_auth="true"
        (umask 077 && jq --argjson ao "$allow_open" --argjson ha "$has_auth" \
            '. + {allow_open:$ao,has_auth:$ha}' "$DUFS_CONF_FILE" \
            > "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && chmod 600 "${DUFS_CONF_FILE}.tmp.$$" 2>/dev/null && mv -f "${DUFS_CONF_FILE}.tmp.$$" "$DUFS_CONF_FILE")
    fi

    [ -x /usr/bin/maxnet_storage_manager.sh ] && /usr/bin/maxnet_storage_manager.sh --update >/dev/null 2>&1 || true
    return 0
}

USB_NO_UAS_FILE="/etc/maxnet_usb_no_uas"

append_usb_param_quirk() {
    local pfile="$1" entry="$2" cur=""
    [ -w "$pfile" ] && [ -n "$entry" ] || return 0
    cur=$(cat "$pfile" 2>/dev/null | tr -d ' \t\r\n')
    case ",${cur}," in
        *",${entry},"*) return 0 ;;
    esac
    if [ -n "$cur" ]; then
        printf '%s,%s\n' "$cur" "$entry" > "$pfile" 2>/dev/null || true
    else
        printf '%s\n' "$entry" > "$pfile" 2>/dev/null || true
    fi
}

apply_persisted_usb_storage_quirks() {
    local vp=""
    [ -r "$USB_NO_UAS_FILE" ] || return 0
    while IFS= read -r vp || [ -n "$vp" ]; do
        vp=$(printf '%s' "$vp" | tr -cd '0-9a-fA-F:')
        case "$vp" in
            [0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]:[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F])
                append_usb_param_quirk "/sys/module/usb_storage/parameters/quirks" "${vp}:u"
                append_usb_param_quirk "/sys/module/usbcore/parameters/quirks" "${vp}:k"
                ;;
        esac
    done < "$USB_NO_UAS_FILE"
}

find_usb_storage_parent() {
    local disk_base="$1" cur="" depth=0
    [ -e "/sys/block/${disk_base}/device" ] || return 1
    cur=$(readlink -f "/sys/block/${disk_base}/device" 2>/dev/null || true)
    while [ -n "$cur" ] && [ "$cur" != "/" ] && [ "$depth" -lt 10 ]; do
        if [ -r "${cur}/idVendor" ] && [ -r "${cur}/idProduct" ]; then
            printf '%s\n' "$cur"
            return 0
        fi
        cur=$(dirname "$cur")
        depth=$((depth + 1))
    done
    return 1
}

is_usb_disk_uas() {
    local disk_base="$1" usb_dir="" drv=""
    [ -e "/sys/block/${disk_base}/device" ] || return 1
    case "$(readlink -f "/sys/block/${disk_base}/device" 2>/dev/null || true)" in
        *uas*) return 0 ;;
    esac
    usb_dir=$(find_usb_storage_parent "$disk_base" || true)
    if [ -n "$usb_dir" ]; then
        for drv in "${usb_dir}"/*:*/driver; do
            [ -L "$drv" ] || continue
            case "$(readlink "$drv" 2>/dev/null || true)" in
                *uas*) return 0 ;;
            esac
        done
    fi
    return 1
}

tune_usb_block_device() {
    local disk_base="$1" usb_dir="" hub_dir="" rot=0 is_uas=0
    local target_ra=1024 target_ms=256 cur_ra=0 cur_ms=0 hw_max=0 nr_req=64
    [ -d "/sys/block/${disk_base}/queue" ] || return 0

    usb_dir=$(find_usb_storage_parent "$disk_base" || true)
    if [ -n "$usb_dir" ]; then
        for _d in "$usb_dir" "$(dirname "$usb_dir")"; do
            [ -w "${_d}/power/control" ] && echo on > "${_d}/power/control" 2>/dev/null || true
            [ -w "${_d}/power/autosuspend" ] && echo -1 > "${_d}/power/autosuspend" 2>/dev/null || true
            [ -w "${_d}/power/usb2_hardware_lpm" ] && echo N > "${_d}/power/usb2_hardware_lpm" 2>/dev/null || true
            [ -w "${_d}/power/usb3_hardware_lpm_u1" ] && echo N > "${_d}/power/usb3_hardware_lpm_u1" 2>/dev/null || true
            [ -w "${_d}/power/usb3_hardware_lpm_u2" ] && echo N > "${_d}/power/usb3_hardware_lpm_u2" 2>/dev/null || true
        done
    fi

    [ -r "/sys/block/${disk_base}/queue/rotational" ] && rot=$(cat "/sys/block/${disk_base}/queue/rotational" 2>/dev/null || echo 0)
    is_usb_disk_uas "$disk_base" && is_uas=1

    # Spinning USB HDDs & UAS enclosures saturate cheap USB-SATA bridges and drop off 900mA bus power
    # when pushed with 1024KB bursts; cap them to Linux USB-safe 120KB / 512KB read-ahead.
    if [ "${rot:-0}" -eq 1 ] || [ "$is_uas" -eq 1 ]; then
        target_ms=120
        target_ra=512
        nr_req=32
    fi

    if [ -w "/sys/block/${disk_base}/queue/read_ahead_kb" ]; then
        cur_ra=$(cat "/sys/block/${disk_base}/queue/read_ahead_kb" 2>/dev/null || echo 0)
        [ "${cur_ra:-0}" -ne "$target_ra" ] 2>/dev/null && echo "$target_ra" > "/sys/block/${disk_base}/queue/read_ahead_kb" 2>/dev/null || true
    fi
    if [ -r "/sys/block/${disk_base}/queue/max_hw_sectors_kb" ] && [ -w "/sys/block/${disk_base}/queue/max_sectors_kb" ]; then
        hw_max=$(cat "/sys/block/${disk_base}/queue/max_hw_sectors_kb" 2>/dev/null || echo 120)
        [ "$hw_max" -lt "$target_ms" ] 2>/dev/null && target_ms="$hw_max"
        [ "$target_ms" -ge 64 ] 2>/dev/null && {
            cur_ms=$(cat "/sys/block/${disk_base}/queue/max_sectors_kb" 2>/dev/null || echo 0)
            [ "${cur_ms:-0}" -ne "$target_ms" ] 2>/dev/null && echo "$target_ms" > "/sys/block/${disk_base}/queue/max_sectors_kb" 2>/dev/null || true
        }
    fi
    if [ -w "/sys/block/${disk_base}/queue/nr_requests" ]; then
        echo "$nr_req" > "/sys/block/${disk_base}/queue/nr_requests" 2>/dev/null || true
    fi
}

recover_unstable_uas_drives() {
    local d disk_base usb_dir vid pid vp stamp now_ts prev_ts errs=0 mp
    command -v dmesg >/dev/null 2>&1 || return 0
    for d in /sys/block/sd[a-z]; do
        [ -d "$d" ] || continue
        disk_base=$(basename "$d")
        is_usb_disk_uas "$disk_base" || continue
        usb_dir=$(find_usb_storage_parent "$disk_base" || true)
        [ -n "$usb_dir" ] || continue
        vid=$(cat "${usb_dir}/idVendor" 2>/dev/null | tr -cd '0-9a-fA-F')
        pid=$(cat "${usb_dir}/idProduct" 2>/dev/null | tr -cd '0-9a-fA-F')
        [ -n "$vid" ] && [ -n "$pid" ] || continue
        vp="${vid}:${pid}"

        # Only fall back from UAS to usb-storage BOT if recent kernel log lines show active UAS/USB reset errors
        errs=$(dmesg 2>/dev/null | tail -n 100 | grep -cE "uas_pre_reset|uas_zap_pending|failed to restore interface 0 altsetting|Can't restore configuration.*-110|I/O error, dev ${disk_base}|Aborting journal on device ${disk_base}" || true)
        [ "${errs:-0}" -ge 1 ] 2>/dev/null || continue

        stamp="/tmp/maxnet_uas_fallback_${vid}_${pid}"
        now_ts=$(date +%s 2>/dev/null || echo 0)
        if [ -f "$stamp" ]; then
            prev_ts=$(cat "$stamp" 2>/dev/null || echo 0)
            [ $((now_ts - prev_ts)) -lt 120 ] 2>/dev/null && continue
        fi
        printf '%s\n' "$now_ts" > "$stamp"

        if [ ! -f "$USB_NO_UAS_FILE" ] || ! grep -qi "^${vp}$" "$USB_NO_UAS_FILE" 2>/dev/null; then
            printf '%s\n' "$vp" >> "$USB_NO_UAS_FILE" 2>/dev/null || true
        fi
        append_usb_param_quirk "/sys/module/usb_storage/parameters/quirks" "${vp}:u"
        append_usb_param_quirk "/sys/module/usbcore/parameters/quirks" "${vp}:k"

        logger -t maxnet-storage "UAS instability detected on ${disk_base} (${vp}, errs=${errs}); switching enclosure to usb-storage BOT mode"
        sync 2>/dev/null || true
        for mp in $(awk -v dev="/dev/${disk_base}" 'index($1, dev) == 1 {print $2}' /proc/mounts 2>/dev/null); do
            umount "$mp" 2>/dev/null || umount -l "$mp" 2>/dev/null || true
        done
        if [ -w "${usb_dir}/authorized" ]; then
            echo 0 > "${usb_dir}/authorized" 2>/dev/null || true
            sleep 1
            echo 1 > "${usb_dir}/authorized" 2>/dev/null || true
        fi
    done
}
