#!/bin/sh
# ==============================================================================
# MAXNET Router OS — emit_event
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# MAXNET Shared Event Emitter Helper (routes to System Alerts & checked Webhooks)
# Usage: emit_maxnet_event "<event_type>" "<level>" "<title>" "<message>" ["<reason>"] ["<proof>"]

emit_maxnet_event() {
  local ev_type="$1" level="$2" title="$3" msg="$4" reason="${5:-}" proof="${6:-}"
  [ -n "$ev_type" ] && [ -n "$title" ] || return 0
  [ -x /www/cgi-bin/webhooks ] || return 0
  local payload=""
  payload=$(jq -cn \
    --arg ev "$ev_type" \
    --arg lv "${level:-info}" \
    --arg ti "$title" \
    --arg ms "$msg" \
    --arg rs "$reason" \
    --arg pf "$proof" \
    '{action:"dispatch", event_type:$ev, level:$lv, title:$ti, message:$ms, reason:$rs, proof:$pf}' 2>/dev/null)
  [ -n "$payload" ] || return 0
  (
    unset GATEWAY_INTERFACE HTTP_COOKIE HTTP_AUTHORIZATION HTTP_ORIGIN HTTP_HOST HTTP_X_REAL_IP HTTP_X_FORWARDED_FOR HTTP_X_MAXNET_INTERNAL HTTP_ACCEPT_ENCODING
    MAXNET_INTERNAL_IPC=1 \
    REQUEST_METHOD=POST \
    QUERY_STRING="action=dispatch" \
    CONTENT_LENGTH="${#payload}" \
    POST_DATA="$payload" \
    /www/cgi-bin/webhooks >/dev/null 2>&1
  ) &
}
