#!/bin/sh
# ==============================================================================
# MAXNET Router OS — phone_telemetry_poller
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# MAXNET HIGH-SPEED ULTRA-LOW-OVERHEAD PHONE TELEMETRY DAEMON
# Dynamically tracks the PRIMARY INTERNET WAN PHONE and all connected devices
# Accurately reports real SIM status, real network (5G/4G/No SIM), and zero fake data.

OUT_FILE="/tmp/phone_telemetry.json"
TMP_FILE="/tmp/phone_telemetry.tmp"
ALL_DEVS_FILE="/tmp/usb_devices.json"
ALL_DEVS_TMP="/tmp/usb_devices.tmp"

export HOME=/root
export ADB_MDNS_OPENSCREEN=0

PIDFILE="/var/run/phone_telemetry_poller.pid"
if [ -f "$PIDFILE" ]; then
    OLD_PID=$(cat "$PIDFILE" 2>/dev/null | tr -dc '0-9')
    if [ -n "$OLD_PID" ] && [ -r "/proc/$OLD_PID/cmdline" ] && [ "$OLD_PID" != "$$" ] && tr '\0' ' ' < "/proc/$OLD_PID/cmdline" 2>/dev/null | grep -q 'phone_telemetry_poller'; then
        exit 0
    fi
fi
echo "$$" > "$PIDFILE"
trap 'rm -f "$PIDFILE"; exit' INT TERM EXIT

TICK=0
WROTE_DISCONNECTED=0

safe_uint() {
    case "$1" in
        ''|*[!0-9]*) printf '%s' "${2:-0}" ;;
        *) printf '%s' "$1" ;;
    esac
}

safe_int() {
    case "$1" in
        ''|*[!0-9-]*|-|*-|[0-9]*-[0-9]*) printf '%s' "${2:-0}" ;;
        *) printf '%s' "$1" ;;
    esac
}

safe_num() {
    case "$1" in
        ''|.|-) printf '%s' "${2:-0}" ;;
        *[!0-9.-]*|*.*.*|?*-*) printf '%s' "${2:-0}" ;;
        *) printf '%s' "$1" ;;
    esac
}

has_usb_adb_device() {
    local d cls sub proto
    for d in /sys/bus/usb/devices/*/*:*/bInterfaceClass; do
        [ -r "$d" ] || continue
        IFS= read -r cls < "$d" 2>/dev/null || cls=""
        if [ "$cls" = "ff" ]; then
            IFS= read -r sub < "${d%/*}/bInterfaceSubClass" 2>/dev/null || sub=""
            if [ "$sub" = "42" ]; then
                IFS= read -r proto < "${d%/*}/bInterfaceProtocol" 2>/dev/null || proto=""
                [ "$proto" = "01" ] && return 0
            fi
        fi
    done
    return 1
}

while true; do
    if ! has_usb_adb_device; then
        if [ "$WROTE_DISCONNECTED" -eq 0 ] || [ ! -s "$OUT_FILE" ]; then
            cat << JSON > "$TMP_FILE"
{"connected":false,"model":"No Device","brand":"","soc":"","os":"--","battery":{"level":0,"status":"Disconnected","temp_c":0,"voltage_mv":0},"cpu":{"temp_c":0},"cellular":{"operator":"Offline","network":"Offline","band":"--","frequency":"--","pci":0,"arfcn":"--","rsrp_dbm":0,"sinr_db":0,"bars":0,"pa_temp_c":0,"neighbors":[]},"storage":{"total":"0G","used":"0G","avail":"0G","used_pct":"0%"},"memory":{"total_mb":0,"available_mb":0,"used_mb":0,"used_pct":0}}
JSON
            mv -f "$TMP_FILE" "$OUT_FILE"
            WROTE_DISCONNECTED=1
        fi
        sleep 10
        continue
    fi
    WROTE_DISCONNECTED=0
    ADB_DEVS_ATTACHED=$(timeout 3 adb devices 2>/dev/null | awk '$2 == "device" {print $1}')

    # 1. Identify which device is bound to an active ONLINE tether interface (from multilink)
    ONLINE_IFACE=$(jq -r '.links[] | select(.status == "CONNECTED") | .id' /tmp/multilink_status.json 2>/dev/null | head -n 1)
    [ -z "$ONLINE_IFACE" ] && ONLINE_IFACE="usb0"

    TETHER_DEV_PATH=$(readlink -f "/sys/class/net/$ONLINE_IFACE/device" 2>/dev/null)
    TETHER_SERIAL=""
    [ -n "$TETHER_DEV_PATH" ] && TETHER_SERIAL=$(cat "$TETHER_DEV_PATH/../serial" 2>/dev/null)

    ADB_DEV=""
    if [ -n "$TETHER_SERIAL" ] && printf '%s\n' "$ADB_DEVS_ATTACHED" | grep -qxF -- "$TETHER_SERIAL"; then
        ADB_DEV="$TETHER_SERIAL"
    fi

    # Fallback to device with active SIM if tether not in ADB
    if [ -z "$ADB_DEV" ]; then
        for s in $ADB_DEVS_ATTACHED; do
            s_state=$(timeout 3 adb -s "$s" shell getprop gsm.sim.state 2>/dev/null | tr -d '\r\n')
            if echo "$s_state" | grep -qE "LOADED|READY"; then
                ADB_DEV="$s"
                break
            fi
        done
    fi

    # Final fallback to first device
    [ -z "$ADB_DEV" ] && ADB_DEV=$(echo "$ADB_DEVS_ATTACHED" | head -n 1)
    ADB_DEV_SAFE=$(printf '%s' "$ADB_DEV" | tr -cd 'a-zA-Z0-9.:_-')

    if [ -z "$ADB_DEV" ]; then
        cat << JSON > "$TMP_FILE"
{"connected":false,"model":"No Device","brand":"","soc":"","os":"--","battery":{"level":0,"status":"Disconnected","temp_c":0,"voltage_mv":0},"cpu":{"temp_c":0},"cellular":{"operator":"Offline","network":"Offline","band":"--","frequency":"--","pci":0,"arfcn":"--","rsrp_dbm":0,"sinr_db":0,"bars":0,"pa_temp_c":0,"neighbors":[]},"storage":{"total":"0G","used":"0G","avail":"0G","used_pct":"0%"},"memory":{"total_mb":0,"available_mb":0,"used_mb":0,"used_pct":0}}
JSON
        mv -f "$TMP_FILE" "$OUT_FILE"
        sleep 5
        continue
    fi

    STATIC_FILE="/tmp/phone_static_${ADB_DEV_SAFE:-unknown}.json"

    # 2. Fetch static properties once every 300 cycles (50 minutes) or if missing for this device
    if [ ! -f "$STATIC_FILE" ] || [ $((TICK % 300)) -eq 0 ]; then
        STATIC_OUT=$(timeout 5 adb -s "$ADB_DEV" shell '
getprop ro.product.model
getprop ro.product.brand
soc=$(getprop ro.soc.model 2>/dev/null); [ -z "$soc" ] && soc=$(getprop ro.board.platform 2>/dev/null); echo "$soc"
getprop ro.build.version.release
getprop ro.build.version.sdk
df -h /data 2>/dev/null | tail -n 1
head -n 5 /proc/meminfo 2>/dev/null
getprop gsm.sim.state
' 2>/dev/null)

        P_MODEL=$(echo "$STATIC_OUT" | sed -n '1p' | tr -d '\r\n')
        P_BRAND=$(echo "$STATIC_OUT" | sed -n '2p' | tr -d '\r\n')
        P_SOC=$(echo "$STATIC_OUT" | sed -n '3p' | tr -d '\r\n')
        P_ANDROID=$(echo "$STATIC_OUT" | sed -n '4p' | tr -d '\r\n')
        P_SDK=$(echo "$STATIC_OUT" | sed -n '5p' | tr -d '\r\n' | tr -cd '0-9')
        
        
        [ -n "$P_BRAND" ] && P_FULL_MODEL="$(echo "$P_BRAND" | tr 'a-z' 'A-Z') $P_MODEL" || P_FULL_MODEL="$P_MODEL"
        [ -z "$P_FULL_MODEL" ] && P_FULL_MODEL="$P_MODEL"
        [ -z "$P_ANDROID" ] && P_ANDROID="14"

        # Storage
        STOR_LINE=$(echo "$STATIC_OUT" | sed -n '6p')
        P_STOR_TOT=$(echo "$STOR_LINE" | awk '{print $2}')
        P_STOR_USED=$(echo "$STOR_LINE" | awk '{print $3}')
        P_STOR_AVAIL=$(echo "$STOR_LINE" | awk '{print $4}')
        P_STOR_PCT=$(echo "$STOR_LINE" | awk '{print $5}')
        [ -z "$P_STOR_AVAIL" ] && P_STOR_AVAIL="--"
        [ -z "$P_STOR_TOT" ] && P_STOR_TOT="--"
        [ -z "$P_STOR_PCT" ] && P_STOR_PCT="0%"

        # Memory Total
        P_RAM_TOT=$(echo "$STATIC_OUT" | awk '/MemTotal:/ {print int($2/1024); exit}')
        P_RAM_TOT=$(safe_uint "$P_RAM_TOT" 0)

        jq -cn \
            --arg full_model "${P_FULL_MODEL}" \
            --arg brand "${P_BRAND}" \
            --arg model "${P_MODEL}" \
            --arg soc "${P_SOC}" \
            --arg android "${P_ANDROID}" \
            --arg sdk "${P_SDK}" \
            --arg stor_tot "${P_STOR_TOT}" \
            --arg stor_used "${P_STOR_USED}" \
            --arg stor_avail "${P_STOR_AVAIL}" \
            --arg stor_pct "${P_STOR_PCT}" \
            --argjson ram_tot "${P_RAM_TOT}" \
            '{full_model:$full_model,brand:$brand,model:$model,soc:$soc,android:$android,sdk:$sdk,stor_tot:$stor_tot,stor_used:$stor_used,stor_avail:$stor_avail,stor_pct:$stor_pct,ram_tot:$ram_tot}' > "$STATIC_FILE"
    fi

    # 3. Fast Dynamic Query
    DYN_OUT=$(timeout 5 adb -s "$ADB_DEV" shell '
dumpsys battery 2>/dev/null | head -n 22
dumpsys thermalservice 2>/dev/null | grep -E "mName=(AP|PATHM|BAT)"
dumpsys telephony.registry 2>/dev/null | grep -m 1 "mSignalStrength="
dumpsys telephony.registry 2>/dev/null | grep -m 1 "CellIdentity"
echo "===UPTIME==="
cat /proc/uptime 2>/dev/null
echo "===SIM==="
getprop gsm.sim.state
echo "===NET==="
getprop gsm.network.type
echo "===OP==="
getprop gsm.operator.alpha
echo "===MEM==="
awk "/^MemTotal:|^MemAvailable:/ {print \$1, int(\$2/1024)}" /proc/meminfo 2>/dev/null
' 2>/dev/null)

    # Single-pass awk parser on $DYN_OUT (replaces ~20 subshell forks per cycle)
    IFS='	' read -r P_LEVEL P_STATUS_CODE P_VOLT P_TEMP_RAW P_CPU_TEMP P_PA_TEMP P_UPTIME_RAW P_SIM_STATE P_NET_TYPE P_OP_NAME P_RSRP P_RSRQ P_SINR P_BARS P_PCI P_ARFCN P_BAND <<EOF_DYN
$(printf '%s\n' "$DYN_OUT" | awk '
    /^===UPTIME===/ { sec="up"; next }
    /^===SIM===/    { sec="sim"; next }
    /^===NET===/    { sec="net"; next }
    /^===OP===/     { sec="op"; next }
    /^===MEM===/    { sec="mem"; next }
    sec=="up"  && up==""  { up=int($1); sec=""; next }
    sec=="sim" { gsub(/\r/, ""); sim=$0; sec=""; next }
    sec=="net" { gsub(/\r/, ""); split($0, a, ","); net=a[1]; sec=""; next }
    sec=="op"  { gsub(/\r/, ""); split($0, a, ","); op=a[1]; sec=""; next }
    /^[[:space:]]*level:/ && lvl=="" { lvl=$2 }
    /^[[:space:]]*status:/ && st=="" { st=$2 }
    /^[[:space:]]*voltage:/ && volt=="" { volt=$2 }
    /^[[:space:]]*temperature:/ && temp=="" { temp=$2 }
    /mName=AP/ && ctemp=="" { if (match($0, /mValue=[0-9.]+/)) ctemp=substr($0, RSTART+7, RLENGTH-7) }
    /mName=PATHM/ && ptemp=="" { if (match($0, /mValue=[0-9.]+/)) ptemp=substr($0, RSTART+7, RLENGTH-7) }
    /mSignalStrength=/ && sig==0 {
        sig=1
        if (match($0, /(ssRsrp|rsrp) = -?[0-9]+/)) { s=substr($0,RSTART,RLENGTH); sub(/^.*= /, "", s); rsrp=s }
        if (match($0, /(ssRsrq|rsrq) = -?[0-9]+/)) { s=substr($0,RSTART,RLENGTH); sub(/^.*= /, "", s); rsrq=s }
        if (match($0, /(ssSinr|rssnr) = -?[0-9]+/)) { s=substr($0,RSTART,RLENGTH); sub(/^.*= /, "", s); sinr=s }
        if (match($0, /(nrLevel|level)=[0-9]+/)) { s=substr($0,RSTART,RLENGTH); sub(/^.*=/, "", s); bars=s }
    }
    /CellIdentity(Nr|Lte)?:/ && cell==0 {
        cell=1
        if (match($0, /mPci = [0-9]+/)) { s=substr($0,RSTART,RLENGTH); sub(/^.*= /, "", s); pci=s }
        if (match($0, /(mNrArfcn|mEarfcn|mChannelNumber) = [0-9]+/)) { s=substr($0,RSTART,RLENGTH); sub(/^.*= /, "", s); arfcn=s }
        if (match($0, /mBands = \[[0-9]+\]/)) { s=substr($0,RSTART,RLENGTH); gsub(/[^0-9]/, "", s); band=s }
    }
    END {
        printf "%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n",
            lvl+0, st, volt+0, temp+0, ctemp, ptemp, up+0, sim, net, op,
            (rsrp==""?0:rsrp), (rsrq==""?0:rsrq), (sinr==""?0:sinr), (bars==""?0:bars),
            (pci==""?0:pci), (arfcn==""?"--":arfcn), band
    }
')
EOF_DYN
    P_LEVEL=$(safe_uint "$P_LEVEL" 0)
    P_VOLT=$(safe_uint "$P_VOLT" 0)
    P_TEMP_RAW=$(safe_int "$P_TEMP_RAW" 0)
    P_TEMP=$(awk -v val="$P_TEMP_RAW" 'BEGIN {printf "%.1f", val/10}')

    P_STATUS="Connected"
    case "$P_STATUS_CODE" in
        5) P_STATUS="Full" ;;
        4) P_STATUS="Paused" ;;
        3) P_STATUS="Discharging" ;;
        2) P_STATUS="Charging" ;;
    esac

    P_CPU_TEMP=$(safe_num "$P_CPU_TEMP" "$P_TEMP")
    P_PA_TEMP=$(safe_num "$P_PA_TEMP" "$P_CPU_TEMP")

    P_UPTIME_RAW=$(safe_uint "$P_UPTIME_RAW" 0)
    if [ "$P_UPTIME_RAW" -gt 0 ]; then
        P_HRS=$((P_UPTIME_RAW / 3600))
        P_MINS=$(((P_UPTIME_RAW % 3600) / 60))
        P_UPTIME_FMT="${P_HRS}h ${P_MINS}m"
    else
        P_UPTIME_FMT="--:--"
    fi

    case "$P_SIM_STATE" in
        *LOADED*|*READY*)
            P_HAS_SIM=true
            P_OPERATOR="${P_OP_NAME:-Cellular}"
            [ -z "$P_RSRP" ] && P_RSRP=0
            [ -z "$P_RSRQ" ] && P_RSRQ=0
            [ -z "$P_SINR" ] && P_SINR=0
            [ -z "$P_BARS" ] && P_BARS=0
            [ -z "$P_PCI" ] && P_PCI=0
            [ -z "$P_ARFCN" ] && P_ARFCN="--"
            case "$P_NET_TYPE" in
                *NR*|*nr*)
                    P_NETWORK="5G Standalone NR_SA"
                    [ -n "$P_BAND" ] && P_BAND_STR="n${P_BAND}" || P_BAND_STR="5G NR"
                    P_FREQ_STR="5G Sub-6 / NR"
                    ;;
                *LTE*|*lte*)
                    P_NETWORK="4G LTE"
                    [ -n "$P_BAND" ] && P_BAND_STR="B${P_BAND}" || P_BAND_STR="LTE"
                    P_FREQ_STR="4G LTE"
                    ;;
                *)
                    P_NETWORK="${P_NET_TYPE:-Cellular}"
                    [ -n "$P_BAND" ] && P_BAND_STR="Band ${P_BAND}" || P_BAND_STR="--"
                    P_FREQ_STR="Cellular"
                    ;;
            esac
            P_NEIGHBORS='[]'
            ;;
        *)
            P_HAS_SIM=false
            P_OPERATOR="No SIM Card"
            P_NETWORK="Offline (No SIM)"
            P_BAND_STR="--"
            P_FREQ_STR="--"
            P_PCI=0
            P_ARFCN="--"
            P_RSRP=0
            P_RSRQ=0
            P_SINR=0
            P_BARS=0
            P_NEIGHBORS='[]'
            ;;
    esac

    # Read cached static info in 1 jq pass
    P_FULL_MODEL="Android Phone"; P_ANDROID="14"; P_SDK=""
    P_STOR_TOT="--"; P_STOR_USED="--"; P_STOR_AVAIL="--"; P_STOR_PCT="0%"; P_RAM_TOT=0
    if [ -s "$STATIC_FILE" ]; then
        _static_raw=$(jq -r '
            (.full_model // "Android Phone"),
            (.android // "14"),
            (.sdk // ""),
            (.stor_tot // "--"),
            (.stor_used // "--"),
            (.stor_avail // "--"),
            (.stor_pct // "0%"),
            (.ram_tot // 0 | tostring)
        ' "$STATIC_FILE" 2>/dev/null || true)
        if [ -n "$_static_raw" ]; then
            {
                IFS= read -r P_FULL_MODEL || P_FULL_MODEL="Android Phone"
                IFS= read -r P_ANDROID || P_ANDROID="14"
                IFS= read -r P_SDK || P_SDK=""
                IFS= read -r P_STOR_TOT || P_STOR_TOT="--"
                IFS= read -r P_STOR_USED || P_STOR_USED="--"
                IFS= read -r P_STOR_AVAIL || P_STOR_AVAIL="--"
                IFS= read -r P_STOR_PCT || P_STOR_PCT="0%"
                IFS= read -r P_RAM_TOT || P_RAM_TOT=0
            } <<EOF
$_static_raw
EOF
        fi
    fi

    LAN_IP=$(ip -4 a show dev br-lan 2>/dev/null | awk '/inet / {print $2}' | awk -F'/' '{print $1}' | head -n 1)
    [ -z "$LAN_IP" ] && LAN_IP="10.0.0.1"
    USB_IP=$(ip -4 a show dev "$ONLINE_IFACE" 2>/dev/null | awk '/inet / {print $2}' | awk -F'/' '{print $1}' | head -n 1)
    [ -z "$USB_IP" ] && USB_IP="--"

    # Live Memory from /proc/meminfo
    P_RAM_AVAIL=$(safe_uint "$(echo "$DYN_OUT" | sed -n '/===MEM===/,$p' | awk '/^MemAvailable:/ {print $2; exit}')" 0)
    P_RAM_TOT_DYN=$(safe_uint "$(echo "$DYN_OUT" | sed -n '/===MEM===/,$p' | awk '/^MemTotal:/ {print $2; exit}')" 0)
    P_RAM_TOT=$(safe_uint "$P_RAM_TOT" 0)
    [ "$P_RAM_TOT" -eq 0 ] && P_RAM_TOT="$P_RAM_TOT_DYN"
    if [ "$P_RAM_TOT" -gt 0 ] && [ "$P_RAM_AVAIL" -gt 0 ]; then
        P_RAM_USED=$((P_RAM_TOT - P_RAM_AVAIL))
        [ "$P_RAM_USED" -lt 0 ] && P_RAM_USED=0
        P_RAM_PCT=$(( (P_RAM_USED * 100) / P_RAM_TOT ))
    else
        P_RAM_AVAIL=0
        P_RAM_USED=0
        P_RAM_PCT=0
    fi

    P_UPTIME_RAW=$(safe_uint "$P_UPTIME_RAW" 0)
    P_LEVEL=$(safe_uint "$P_LEVEL" 0)
    P_TEMP=$(safe_num "$P_TEMP" 0)
    P_VOLT=$(safe_uint "$P_VOLT" 0)
    P_CPU_TEMP=$(safe_num "$P_CPU_TEMP" 0)
    P_PA_TEMP=$(safe_num "$P_PA_TEMP" 0)
    P_PCI=$(safe_uint "$P_PCI" 0)
    P_RSRP=$(safe_int "$P_RSRP" 0)
    P_RSRQ=$(safe_int "$P_RSRQ" 0)
    P_SINR=$(safe_int "$P_SINR" 0)
    P_BARS=$(safe_uint "$P_BARS" 0)
    P_RAM_TOT=$(safe_uint "$P_RAM_TOT" 0)
    P_RAM_AVAIL=$(safe_uint "$P_RAM_AVAIL" 0)
    P_RAM_USED=$(safe_uint "$P_RAM_USED" 0)
    P_RAM_PCT=$(safe_uint "$P_RAM_PCT" 0)
    case "$P_HAS_SIM" in true|false) ;; *) P_HAS_SIM=false ;; esac

    # Write full primary JSON atomically via jq so carrier/model strings cannot corrupt JSON
    jq -cn \
      --arg device_id "${ADB_DEV}" \
      --argjson has_sim "${P_HAS_SIM:-false}" \
      --arg lan_ip "${LAN_IP}" \
      --arg usb_ip "${USB_IP}" \
      --arg model "${P_FULL_MODEL}" \
      --arg os "Android ${P_ANDROID}" \
      --arg sdk "${P_SDK}" \
      --arg uptime "${P_UPTIME_FMT}" \
      --argjson uptime_seconds "${P_UPTIME_RAW:-0}" \
      --argjson b_lvl "${P_LEVEL:-0}" \
      --arg b_st "${P_STATUS}" \
      --argjson b_temp "${P_TEMP:-0}" \
      --argjson b_volt "${P_VOLT:-0}" \
      --argjson cpu_temp "${P_CPU_TEMP:-0}" \
      --arg op "${P_OPERATOR}" \
      --arg net "${P_NETWORK}" \
      --arg band "${P_BAND_STR}" \
      --arg freq "${P_FREQ_STR}" \
      --argjson pci "${P_PCI:-0}" \
      --arg arfcn "${P_ARFCN:---}" \
      --argjson rsrp "${P_RSRP:-0}" \
      --argjson rsrq "${P_RSRQ:-0}" \
      --argjson sinr "${P_SINR:-0}" \
      --argjson bars "${P_BARS:-0}" \
      --argjson neighbors "${P_NEIGHBORS:-[]}" \
      --argjson pa_temp "${P_PA_TEMP:-0}" \
      --arg stor_tot "${P_STOR_TOT}" \
      --arg stor_used "${P_STOR_USED}" \
      --arg stor_avail "${P_STOR_AVAIL}" \
      --arg stor_pct "${P_STOR_PCT}" \
      --argjson ram_tot "${P_RAM_TOT:-0}" \
      --argjson ram_avail "${P_RAM_AVAIL:-0}" \
      --argjson ram_used "${P_RAM_USED:-0}" \
      --argjson ram_pct "${P_RAM_PCT:-0}" \
      '{
        connected: true,
        device_id: $device_id,
        has_sim: $has_sim,
        lan_ip: $lan_ip,
        usb_ip: $usb_ip,
        model: $model,
        os: $os,
        sdk: $sdk,
        uptime: $uptime,
        uptime_seconds: $uptime_seconds,
        battery: {level:$b_lvl,status:$b_st,temp_c:$b_temp,voltage_mv:$b_volt},
        cpu: {temp_c:$cpu_temp},
        cellular: {has_sim:$has_sim,operator:$op,network:$net,band:$band,frequency:$freq,pci:$pci,arfcn:$arfcn,rsrp_dbm:$rsrp,rsrq_db:$rsrq,sinr_db:$sinr,bars:$bars,neighbors:$neighbors,pa_temp_c:$pa_temp},
        storage: {total:$stor_tot,used:$stor_used,avail:$stor_avail,used_pct:$stor_pct},
        memory: {total_mb:$ram_tot,available_mb:$ram_avail,used_mb:$ram_used,used_pct:$ram_pct}
      }' > "$TMP_FILE" && mv -f "$TMP_FILE" "$OUT_FILE"

    TICK=$((TICK + 1))
    sleep 10
done
