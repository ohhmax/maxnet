# ==============================================================================
# MAXNET Router OS — status_clients
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# Generates /cgi-bin/status clients JSON array using conntrack_common.awk helpers.

function is_rand_mac(m,   c2) {
  c2 = tolower(substr(m, 2, 1));
  return (c2 == "2" || c2 == "6" || c2 == "a" || c2 == "e");
}

function get_vendor(m,   p) {
  if (m in mesh_peer_name) return "MAXNET";
  if (m in vendor && vendor[m] != "" && vendor[m] != "Unknown") return vendor[m];
  if (is_rand_mac(m)) return "N/A";
  p = tolower(substr(m, 1, 8));
  # Curated common IEEE OUIs (fast RAM lookup, no external file needed).
  if (p == "00:11:32" || p == "90:09:d0") return "Synology Incorporated";
  if (p == "b0:b2:1c" || p == "24:0a:c4" || p == "30:ae:a4" || p == "3c:61:05" || p == "7c:df:a1" || p == "84:cc:a8" || p == "94:b9:7e" || p == "a4:cf:12" || p == "bc:dd:c2" || p == "c8:c9:a3" || p == "cc:50:e3" || p == "d8:bf:c0" || p == "ec:fa:bc" || p == "f4:cf:a2") return "Espressif Inc.";
  if (p == "f8:59:71" || p == "00:1b:21" || p == "34:13:e8" || p == "3c:f0:11" || p == "40:b0:34" || p == "4c:34:88" || p == "5c:80:b6" || p == "60:67:20" || p == "70:1c:e7" || p == "84:3a:4b" || p == "90:2e:1c" || p == "a0:36:bc" || p == "a4:4e:31" || p == "ac:7b:a1" || p == "b4:96:91" || p == "c8:f7:50" || p == "dc:53:60" || p == "e4:a4:71" || p == "f4:8c:50") return "Intel Corporate";
  if (p == "00:1c:b3" || p == "00:25:00" || p == "14:10:9f" || p == "28:cf:e9" || p == "3c:15:c2" || p == "40:6c:8f" || p == "58:55:ca" || p == "60:fa:cd" || p == "70:de:e2" || p == "80:ea:96" || p == "88:63:df" || p == "98:01:a7" || p == "a4:83:e7" || p == "ac:bc:32" || p == "b8:e8:56" || p == "c8:2a:14" || p == "d0:23:db" || p == "dc:a9:04" || p == "f0:18:98" || p == "f4:5c:89") return "Apple Inc.";
  if (p == "00:16:32" || p == "08:08:c2" || p == "14:49:e0" || p == "28:98:7b" || p == "34:23:ba" || p == "38:01:95" || p == "40:0e:85" || p == "50:32:75" || p == "60:d0:a9" || p == "78:47:1d" || p == "84:25:db" || p == "94:63:d1" || p == "a0:82:1f" || p == "ac:36:13" || p == "b4:3a:28" || p == "c0:bd:d1" || p == "cc:07:ab" || p == "d0:22:be" || p == "e4:40:e2" || p == "f0:25:b7") return "Samsung Electronics";
  if (p == "04:c8:07" || p == "04:cf:8c" || p == "14:f6:5a" || p == "18:59:36" || p == "28:6c:07" || p == "34:80:b3" || p == "44:23:7c" || p == "50:64:2b" || p == "58:44:98" || p == "64:09:80" || p == "64:cc:2e" || p == "78:11:dc" || p == "84:f3:eb" || p == "8c:be:be" || p == "9c:99:a0" || p == "a4:50:46" || p == "ac:f7:f3" || p == "c4:0b:cb" || p == "d4:97:0b" || p == "f0:b4:29" || p == "f8:a4:5f") return "Xiaomi Communications";
  if (p == "30:94:35" || p == "08:6a:0a" || p == "14:9b:f3" || p == "1c:5a:6b" || p == "28:39:26" || p == "38:a4:ed" || p == "48:45:20" || p == "54:25:ea" || p == "70:85:c2" || p == "8c:d9:d6" || p == "a4:4b:d5" || p == "c0:8c:71" || p == "e8:b4:c8") return "Vivo Mobile";
  if (p == "64:a2:f9" || p == "94:65:2d" || p == "c0:ee:fb" || p == "a4:99:47") return "OnePlus Technology";
  if (p == "08:27:ce" || p == "18:4f:32" || p == "2c:5b:b8" || p == "38:29:5a" || p == "44:6e:e5" || p == "64:a2:00" || p == "84:9a:40" || p == "90:e8:68" || p == "b8:c3:85" || p == "d8:5d:e2" || p == "e8:b2:fe") return "OPPO Mobile";
  if (p == "10:65:30" || p == "00:14:22" || p == "18:03:73" || p == "34:17:eb" || p == "54:9f:35" || p == "78:2b:cb" || p == "a4:ba:db" || p == "b8:ca:3a" || p == "d4:be:d9" || p == "f8:b1:56") return "Dell Inc.";
  if (p == "00:1e:0b" || p == "10:1f:74" || p == "2c:44:fd" || p == "3c:d9:2b" || p == "64:51:06" || p == "70:10:6f" || p == "80:c1:6e" || p == "a0:d3:c1" || p == "c8:cb:b8" || p == "d4:c9:ef" || p == "ec:8e:b5") return "HP Inc.";
  if (p == "00:21:cc" || p == "14:2d:27" || p == "28:d2:44" || p == "54:e1:ad" || p == "60:6c:66" || p == "68:f7:28" || p == "8c:16:45" || p == "98:fa:9b" || p == "c8:5b:76" || p == "e8:2a:ea" || p == "f0:79:59") return "Lenovo";
  if (p == "04:92:26" || p == "08:60:6e" || p == "10:bf:48" || p == "1c:87:2c" || p == "2c:fd:a1" || p == "38:d5:47" || p == "40:16:7e" || p == "50:46:5d" || p == "60:45:cb" || p == "70:8b:cd" || p == "9c:5c:8e" || p == "ac:9e:17" || p == "b0:6e:bf" || p == "d8:50:e6") return "ASUSTeK Computer";
  if (p == "00:27:19" || p == "14:cc:20" || p == "18:d6:c7" || p == "30:b5:c2" || p == "50:c7:bf" || p == "54:af:97" || p == "60:e3:27" || p == "74:da:88" || p == "84:16:f9" || p == "98:da:c4" || p == "b0:be:76" || p == "c0:25:e9" || p == "d8:0d:17" || p == "e8:48:b8" || p == "f4:f2:6d") return "TP-Link Technologies";
  if (p == "00:e0:4c" || p == "08:57:00" || p == "1c:bf:ce" || p == "48:5d:60" || p == "54:e6:fc" || p == "70:4d:7b" || p == "80:1f:02" || p == "d4:6a:6a" || p == "e0:b9:a5") return "Realtek Semiconductor";
  if (p == "b8:27:eb" || p == "dc:a6:32" || p == "e4:5f:01" || p == "d8:3a:dd" || p == "2c:cf:67") return "Raspberry Pi";
  if (p == "3c:5a:b4" || p == "54:60:09" || p == "70:3a:cb" || p == "94:eb:2c" || p == "a4:77:33" || p == "d8:eb:46" || p == "f4:f5:d8" || p == "f8:8f:ca") return "Google LLC";
  if (p == "00:0e:58" || p == "18:74:2e" || p == "34:af:2c" || p == "40:b4:cd" || p == "44:65:0d" || p == "50:dc:e7" || p == "68:54:fd" || p == "74:c2:46" || p == "84:d6:d0" || p == "a0:02:dc" || p == "fc:65:de") return "Amazon Technologies";
  if (p == "00:1d:c9" || p == "28:18:78" || p == "50:1a:c5" || p == "60:45:bd" || p == "7c:ed:8d" || p == "b4:ae:2b" || p == "dc:b4:c4") return "Microsoft Corporation";
  if (p == "00:1a:80" || p == "04:5d:4b" || p == "24:e2:71" || p == "30:f9:ed" || p == "70:9e:29" || p == "ac:9b:0a" || p == "f8:d0:ac") return "Sony Corporation";
  if (p == "00:1c:62" || p == "10:68:3f" || p == "20:3d:bd" || p == "34:4d:f7" || p == "58:a2:b5" || p == "64:99:5d" || p == "a8:23:fe" || p == "c4:36:6c") return "LG Electronics";
  if (p == "00:1e:10" || p == "0c:37:dc" || p == "10:44:00" || p == "24:69:a5" || p == "48:db:50" || p == "70:72:3c" || p == "88:e3:ab" || p == "c8:d1:5e") return "Huawei Technologies";
  if (p == "00:0c:e7" || p == "1c:56:fe" || p == "2c:f0:a2") return "MediaTek Inc.";
  if (p == "8c:a3:99" || p == "94:32:51" || p == "fc:b0:de") return "Reliance Jio";
  if (p == "00:26:5a" || p == "14:d6:4d" || p == "28:10:7b" || p == "78:54:2e" || p == "c0:a0:bb" || p == "f0:7d:68") return "D-Link International";
  if (p == "00:14:6c" || p == "04:a1:51" || p == "10:0c:6b" || p == "20:4e:7f" || p == "44:94:fc" || p == "a0:40:a0" || p == "c4:04:15") return "NETGEAR";
  if (p == "10:d0:7a" || p == "60:45:e8" || p == "84:2e:14" || p == "c8:d7:78" || p == "d8:31:34") return "Roku Inc.";
  if (p == "18:68:cb" || p == "44:19:b6" || p == "54:c4:15" || p == "8c:e7:48" || p == "a4:14:37" || p == "bc:ad:28" || p == "c0:56:e3") return "Hikvision";
  if (p == "10:5a:17" || p == "18:69:d8" || p == "50:8a:06" || p == "68:57:2d" || p == "7c:f6:66" || p == "a0:92:08" || p == "d8:1f:12") return "Tuya Smart";
  if (p == "04:e4:51" || p == "2c:be:eb" || p == "3c:28:6d") return "Nothing Technology";
  if (p == "24:46:c8" || p == "40:78:6a" || p == "60:be:b5" || p == "80:6c:1b" || p == "e4:90:7e" || p == "f8:77:b8") return "Motorola Mobility";
  return "N/A";
}

function ip6_rank(addr,   lo) {
  lo = tolower(addr);
  if (lo == "" || lo ~ /^ff/ || lo == "::") return 0;
  if (lo ~ /^[23][0-9a-f]*:/) return 3;
  if (lo ~ /^(fc|fd)[0-9a-f]*:/) return 2;
  if (lo ~ /^fe80:/) return 1;
  return 1;
}

function add_client_ipv6(m, raw_ip, is_live_state,   rk, existing_rk, key, out, n, i, parts, best, best_rk, cur_rk) {
  rk = ip6_rank(raw_ip);
  if (rk == 0) return;
  key = m SUBSEP raw_ip;
  if (!(key in seen_ip6)) {
    seen_ip6[key] = rk;
    ip6_count[m]++;
    ip6_items[m, ip6_count[m]] = raw_ip;
    ip6_ranks[m, ip6_count[m]] = rk + (is_live_state ? 10 : 0);
  } else if (is_live_state) {
    # Upgrade state priority if REACHABLE/DELAY observed later
    n = ip6_count[m];
    for (i = 1; i <= n; i++) {
      if (ip6_items[m, i] == raw_ip && ip6_ranks[m, i] < 10) ip6_ranks[m, i] += 10;
    }
  }
  existing_rk = (m in ipv6_rk) ? ipv6_rk[m] : 0;
  # Rank prefers: Public Global (30/23) > ULA (20/12) > Link-local (10/1), plus live REACHABLE bonus +1 when same scope
  rk_eff = rk * 10 + (is_live_state ? 1 : 0);
  if (!(m in ipv6) || rk_eff > existing_rk) {
    ipv6[m] = raw_ip;
    ipv6_rk[m] = rk_eff;
  }
}

function format_ip6_list_json(m,   cnt, i, rk_pass, out, sep) {
  cnt = (m in ip6_count) ? ip6_count[m] : 0;
  if (cnt <= 0) return "[]";
  out = "[";
  sep = "";
  for (rk_pass = 3; rk_pass >= 1; rk_pass--) {
    for (i = 1; i <= cnt; i++) {
      if ((ip6_ranks[m, i] % 10) == rk_pass) {
        out = out sep "\"" esc_json(ip6_items[m, i]) "\"";
        sep = ",";
      }
    }
  }
  out = out "]";
  return out;
}

BEGIN {
  if (lan_ip == "") lan_ip = "10.0.0.1";
  if (router_mac == "") router_mac = "00:00:00:00:00:00";
  if (router_host == "") router_host = "MAXNET GATEWAY (Host)";

  init_bridge_ports(br_port_map, port_labels, port_wifi);
  load_self_ips(self_ips, lan_ip);

  while ((getline line < "/tmp/dhcp.leases") > 0) {
    split(line, p, " ");
    m = tolower(p[2]);
    nip = norm_ip(p[3]);
    if (m != "" && m != "00:00:00:00:00:00") {
      lease_ip[m] = p[3];
      if (nip != "" && !(nip in self_ips)) ip_to_mac[nip] = m;
      all_macs[m] = 1;
      mac_ip[m] = p[3];
      mac_prio[m] = 20;
      if (p[4] != "" && p[4] != "*") name[m] = p[4];
    }
  }
  close("/tmp/dhcp.leases");

  while ((getline line < "/etc/hosts") > 0) {
    if (line ~ /^[0-9]/) {
      split(line, hp, " ");
      if (hp[2] != "" && !(hp[1] in self_ips)) ip_name[hp[1]] = hp[2];
    }
  }
  close("/etc/hosts");

  while ((getline line < "/tmp/hosts/mesh.hosts") > 0) {
    if (line ~ /^[0-9]/) {
      split(line, hp, " ");
      if (hp[2] != "" && !(hp[1] in self_ips)) ip_name[hp[1]] = (hp[3] != "" ? hp[3] : hp[2]);
    }
  }
  close("/tmp/hosts/mesh.hosts");

  while ((getline lline < "/tmp/lan_names.tsv") > 0) {
    nl = split(lline, lp, "\t");
    lm = tolower(lp[1]);
    lip = lp[2];
    lname = lp[3];
    lmdns = (nl >= 4) ? lp[4] : "";
    lnb = (nl >= 5) ? lp[5] : "";
    lcaps = (nl >= 7) ? lp[7] : "";
    lnip = norm_ip(lip);
    if (lip != "" && !is_ignored_ip(lnip) && !(lnip in self_ips)) {
      if (lname != "" && !(lip in ip_name)) ip_name[lip] = lname;
      if (lmdns != "") ip_mdns[lip] = lmdns;
      if (lnb != "") netbios_name[lip] = lnb;
      if (lcaps != "") {
        ip_caps[lip] = lcaps;
        if (lm != "") mac_caps[lm] = lcaps;
      }
      if (is_unicast_mac(lm) && lip ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/) {
        ip_to_mac[lnip] = lm;
        if (!(lm in mac_prio) || 15 > mac_prio[lm]) {
          mac_ip[lm] = lip;
          mac_prio[lm] = 15;
        }
      }
    }
    if (lm != "" && lname != "" && !(lm in hist_name)) hist_name[lm] = lname;
  }
  close("/tmp/lan_names.tsv");

  blk_cnt = 0;
  while ((getline bline < "/etc/blocked_clients.json") > 0) {
    if (bline ~ /"ip":/ || bline ~ /"mac":/) {
      blk_lines[++blk_cnt] = bline;
      nb = split(bline, bp, "\"");
      for (bi = 1; bi <= nb; bi++) {
        if (bp[bi] == "ip" && bp[bi+2] != "") is_blk[bp[bi+2]] = 1;
        if (bp[bi] == "mac" && bp[bi+2] != "") is_blk[tolower(bp[bi+2])] = 1;
      }
    }
  }
  close("/etc/blocked_clients.json");

  while ((getline nbline < "/tmp/netbios_cache.json") > 0) {
    if (nbline ~ /": "/) {
      split(nbline, nbp, "\"");
      if (nbp[2] != "" && nbp[4] != "") netbios_name[nbp[2]] = nbp[4];
    }
  }
  close("/tmp/netbios_cache.json");

  # Parse static DHCP reservations from /etc/config/dhcp so Device View can badge Static vs DHCP cleanly.
  in_host = 0; h_mac = ""; h_ip = "";
  while ((getline dline < "/etc/config/dhcp") > 0) {
    if (dline ~ /^[[:space:]]*config[[:space:]]+host/) {
      if (in_host) {
        if (h_mac != "") static_mac[tolower(h_mac)] = 1;
        if (h_ip != "") static_ip[h_ip] = 1;
      }
      in_host = 1; h_mac = ""; h_ip = "";
    } else if (dline ~ /^[[:space:]]*config[[:space:]]+/) {
      if (in_host) {
        if (h_mac != "") static_mac[tolower(h_mac)] = 1;
        if (h_ip != "") static_ip[h_ip] = 1;
      }
      in_host = 0; h_mac = ""; h_ip = "";
    } else if (in_host) {
      if (dline ~ /^[[:space:]]*option[[:space:]]+mac[[:space:]]/) {
        val = dline; sub(/^[[:space:]]*option[[:space:]]+mac[[:space:]]+/, "", val); gsub(/['"[:space:]]/, "", val);
        h_mac = val;
      } else if (dline ~ /^[[:space:]]*option[[:space:]]+ip[[:space:]]/) {
        val = dline; sub(/^[[:space:]]*option[[:space:]]+ip[[:space:]]+/, "", val); gsub(/['"[:space:]]/, "", val);
        h_ip = val;
      }
    }
  }
  if (in_host) {
    if (h_mac != "") static_mac[tolower(h_mac)] = 1;
    if (h_ip != "") static_ip[h_ip] = 1;
  }
  close("/etc/config/dhcp");

  # Optional remote Mesh Node hostnames, wireless stations & downstream wired ports gathered by status CGI
  while ((getline rline < "/tmp/maxnet_status_mesh_peers.tsv") > 0) {
    n_rp = split(rline, rp, "\t");
    rm = tolower(rp[1]);
    if (rm != "" && rm != router_mac) {
      if (rp[2] != "") mesh_peer_ip[rm] = rp[2];
      if (rp[3] != "") mesh_peer_name[rm] = rp[3];
      mesh_peer_online[rm] = (rp[4] == "1") ? 1 : 0;
      if (rp[5] != "") mesh_peer_mode[rm] = rp[5];
    }
  }
  close("/tmp/maxnet_status_mesh_peers.tsv");

  while ((getline rcline < "/tmp/maxnet_status_mesh_stas.tsv") > 0) {
    n_rs = split(rcline, rs, "\t");
    rcm = tolower(rs[1]);
    gsub(/[^0-9a-f:]/, "", rcm);
    if (rcm != "") {
      remote_wifi_sta[rcm] = 1;
      if (rs[2] != "") remote_ap_id[rcm] = tolower(rs[2]);
      if (rs[3] != "") remote_ap_name[rcm] = rs[3];
      if (rs[4] != "") remote_ap_ip[rcm] = rs[4];
      if (rs[5] != "") remote_ap_mode[rcm] = rs[5];
      if (rs[6] != "" && !(rcm in wifi_band)) wifi_band[rcm] = rs[6];
      if (rs[7] != "" && !(rcm in wifi_sig)) wifi_sig[rcm] = rs[7] " dBm";
      if (rs[8] != "" && !(rcm in wifi_rate)) wifi_rate[rcm] = rs[8];
      if (rs[9] != "" && !(rcm in wifi_rx_rate)) wifi_rx_rate[rcm] = rs[9];
      # Repeater AP tx_bytes = client DL (rx); AP rx_bytes = client UL (tx)
      if (rs[10] != "" && (rs[10] + 0) > 0) mesh_dl_bytes[rcm] = rs[10] + 0;
      if (rs[11] != "" && (rs[11] + 0) > 0) mesh_ul_bytes[rcm] = rs[11] + 0;
      if (rs[12] != "") wifi_ssid[rcm] = rs[12];
      if (rs[13] != "" && (rs[13] + 0) > 0) wifi_conn_sec[rcm] = rs[13] + 0;
      is_wifi_dev[rcm] = 1;
      all_macs[rcm] = 1;
    }
  }
  close("/tmp/maxnet_status_mesh_stas.tsv");

  while ((getline r6line < "/tmp/maxnet_status_mesh_ip6.tsv") > 0) {
    n_r6 = split(r6line, r6, "\t");
    r6m = tolower(r6[1]);
    gsub(/[^0-9a-f:]/, "", r6m);
    if (r6m != "" && r6[2] != "") {
      add_client_ipv6(r6m, r6[2], 1);
    }
  }
  close("/tmp/maxnet_status_mesh_ip6.tsv");

  while ((getline rwline < "/tmp/maxnet_status_mesh_wired.tsv") > 0) {
    n_rw = split(rwline, rw, "\t");
    rwm = tolower(rw[1]);
    gsub(/[^0-9a-f:]/, "", rwm);
    if (rwm != "" && !(rwm in remote_wifi_sta) && !(rwm in mesh_peer_name)) {
      remote_wired_sta[rwm] = 1;
      if (rw[2] != "") remote_wired_ap_id[rwm] = tolower(rw[2]);
      if (rw[3] != "") remote_wired_ap_name[rwm] = rw[3];
      if (rw[4] != "") remote_wired_ap_ip[rwm] = rw[4];
      if (rw[5] != "") remote_wired_ap_mode[rwm] = rw[5];
      remote_wired_port[rwm] = (rw[6] != "") ? rw[6] : "LAN";
      all_macs[rwm] = 1;
    }
  }
  close("/tmp/maxnet_status_mesh_wired.tsv");

  # Pre-load saved history names before printing live clients
  hist_file = "/tmp/device_history_30d.json";
  if ((getline test_h < hist_file) <= 0) {
    close(hist_file);
    hist_file = "/etc/device_history_30d.json";
    if ((getline test_h < hist_file) <= 0) {
      close(hist_file);
      hist_file = "/etc/device_history_15d.json";
    }
  }
  close(hist_file);
  while ((getline hline < hist_file) > 0) {
    if (hline ~ /"mac":/ && hline ~ /"ip":/) {
      hmac = ""; hip = ""; hname = ""; hport = ""; hlast = 0;
      nh = split(hline, hp, "\"");
      for (k = 1; k <= nh; k++) {
        if (hp[k] == "mac") hmac = tolower(hp[k+2]);
        if (hp[k] == "ip") hip = hp[k+2];
        if (hp[k] == "name") hname = hp[k+2];
        if (hp[k] == "port") hport = hp[k+2];
      }
      if (match(hline, /"last_seen":[ ]*[0-9]+/)) {
        tmp_ls = substr(hline, RSTART, RLENGTH);
        sub(/.*:[ ]*/, "", tmp_ls);
        hlast = tmp_ls + 0;
      }
      if (hmac != "") {
        hist_ip[hmac] = hip;
        if (hlast > 0) hist_last_seen[hmac] = hlast;
        if (hname != "" && hname != "Device" && hname != "Network Client") hist_name[hmac] = hname;
        if (hport != "" && hport != "LAN") hist_port[hmac] = hport;
      }
    }
  }
  close(hist_file);

  while ((getline wline < "/tmp/wifi_stations.tsv") > 0) {
    split(wline, wp, " ");
    w_mac = tolower(wp[1]);
    if (w_mac != "") {
      wifi_sta[w_mac] = wp[2];
      wifi_sig[w_mac] = wp[3] " " wp[4];
      wifi_rate[w_mac] = wp[5] " " wp[6];
      port[w_mac] = "WiFi";
      is_wifi_dev[w_mac] = 1;
      is_on_bridge[w_mac] = 1;
      is_reach[w_mac] = 1;
      all_macs[w_mac] = 1;
    }
  }
  close("/tmp/wifi_stations.tsv");

  while (("/usr/sbin/brctl showmacs br-lan 2>/dev/null" | getline line) > 0) {
    split(line, p, " ");
    if (p[3] == "no") {
      m = tolower(p[2]);
      if (!is_unicast_mac(m)) continue;
      pno = p[1];
      if (!(m in is_wifi_dev)) {
        if (pno in port_labels) {
          port[m] = port_labels[pno];
          if (port_wifi[pno] == 1) {
            is_wifi_dev[m] = 1;
          } else {
            local_wired_mac[m] = 1;
          }
        } else if (pno == "1" || pno == "2" || pno == "3" || pno == "4") {
          port[m] = "LAN " pno;
          local_wired_mac[m] = 1;
        } else {
          port[m] = "WiFi";
          is_wifi_dev[m] = 1;
        }
      }
      is_on_bridge[m] = 1;
    }
  }
  close("/usr/sbin/brctl showmacs br-lan 2>/dev/null");

  tsv_f = "/tmp/traffic_totals.tsv";
  if ((getline < tsv_f) < 0) tsv_f = "/etc/traffic_totals.tsv";
  close(tsv_f);
  while ((getline line < tsv_f) > 0) {
    if (line ~ /^#/ || length(line) < 5) continue;
    split(line, p, " ");
    m = tolower(p[1]);
    rx[m] = p[3] + 0;
    tx[m] = p[4] + 0;
    if (p[5] != "" && p[5] != "Device" && !(m in name)) hist_name[m] = p[5];
  }
  close(tsv_f);

  while (("/sbin/ip -6 neigh show dev br-lan 2>/dev/null" | getline line) > 0) {
    if (line ~ /lladdr/ && line !~ /FAILED/ && line !~ /INCOMPLETE/) {
      n6 = split(line, p6, " ");
      ip6_raw = p6[1];
      ip6_norm = norm_ip(ip6_raw);
      is_v6_live = (line ~ /REACHABLE|DELAY|PERMANENT/) ? 1 : 0;
      for (k = 1; k < n6; k++) {
        if (p6[k] == "lladdr") {
          m = tolower(p6[k+1]);
          if (is_unicast_mac(m)) {
            if (!(ip6_norm in self_ips)) {
              add_client_ipv6(m, ip6_raw, is_v6_live);
            }
            if (!is_ignored_ip(ip6_norm) && !(ip6_norm in self_ips)) {
              ip_to_mac[ip6_norm] = m;
              all_macs[m] = 1;
            }
            if (is_v6_live) is_reach[m] = 1;
          }
          break;
        }
      }
    }
  }
  close("/sbin/ip -6 neigh show dev br-lan 2>/dev/null");

  while (("/sbin/ip -4 neigh show 2>/dev/null" | getline nline) > 0) {
    n4 = split(nline, np, " ");
    nip = np[1];
    n4_norm = norm_ip(nip);
    if (is_ignored_ip(n4_norm)) continue;
    is_brlan = (nline ~ /dev br-lan/) ? 1 : 0;
    if (nline ~ /FAILED/ || nline ~ /INCOMPLETE/) {
      if (is_brlan) failed_ip[nip] = 1;
      continue;
    }
    for (i = 1; i < n4; i++) {
      if (np[i] == "lladdr") {
        nmac = tolower(np[i+1]);
        if (is_unicast_mac(nmac) && nip ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ && !(n4_norm in self_ips)) {
          if (is_brlan) all_macs[nmac] = 1;
          ip_to_mac[n4_norm] = nmac;
          prio = is_brlan ? 5 : 4;
          if (nline ~ /REACHABLE/ || nline ~ /DELAY/ || nline ~ /PERMANENT/) {
            if (is_brlan) is_reach[nmac] = 1;
            prio = (nmac in lease_ip && nip == lease_ip[nmac]) ? 100 : (is_brlan ? 50 : 28);
          } else if (nline ~ /STALE/) {
            prio = (nmac in lease_ip && nip == lease_ip[nmac]) ? 35 : (is_brlan ? 25 : 12);
          } else if (nmac in lease_ip && nip == lease_ip[nmac]) {
            prio = 30;
          }
          if (!(nmac in mac_prio) || prio >= mac_prio[nmac]) {
            mac_ip[nmac] = nip;
            mac_prio[nmac] = prio;
          }
        }
        break;
      }
    }
  }
  close("/sbin/ip -4 neigh show 2>/dev/null");

  while ((getline line < "/proc/net/arp") > 0) {
    if (line ~ /^IP/) continue;
    split(line, p, " ");
    if (p[3] == "0x2" && is_unicast_mac(p[4])) {
      m = tolower(p[4]);
      c_ip = p[1];
      c_norm = norm_ip(c_ip);
      if (c_ip ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ && !is_ignored_ip(c_norm) && !(c_norm in self_ips)) {
        if (p[6] == "br-lan") all_macs[m] = 1;
        if (!(c_norm in ip_to_mac)) ip_to_mac[c_norm] = m;
        prio = (p[6] == "br-lan") ? ((m in lease_ip && c_ip == lease_ip[m]) ? 40 : 18) : 14;
        if (!(m in mac_prio) || prio >= mac_prio[m]) {
          mac_ip[m] = c_ip;
          mac_prio[m] = prio;
        }
      }
    }
  }
  close("/proc/net/arp");

  # Dual-stack IPv4 + IPv6 live conntrack fallback (only when trafficd totals are absent)
  has_td_totals = 0;
  for (tm in rx) { has_td_totals = 1; break; }
  if (!has_td_totals) {
    while ((getline line < "/proc/net/nf_conntrack") > 0) {
      if (!parse_conntrack_flow(line, ip_to_mac, self_ips, fflow)) continue;
      cmac = fflow["mac"];
      con_tx[cmac] += fflow["tx"];
      con_rx[cmac] += fflow["rx"];
    }
    close("/proc/net/nf_conntrack");
  }

  self_name = (op_mode == "router") ? "MAXNET GATEWAY (Host)" : (router_host " (Node)");
  self_ip6 = (router_ip6 != "") ? router_ip6 : ((op_mode == "router") ? "fd00::1" : "");
  printf "[{\"ip\":\"%s\",\"ipv6\":\"%s\",\"mac\":\"%s\",\"name\":\"%s\",\"port\":\"LOCAL (Router)\",\"vendor\":\"MAXNET\",\"dns_name\":\"%s.lan\",\"domain\":\"lan\",\"mdns\":\"%s.local\",\"netbios\":\"%s\",\"llmnr\":\"%s\",\"rx_mb\":\"0.00\",\"tx_mb\":\"0.00\",\"total_mb\":\"0.00\",\"rx_bytes\":0,\"tx_bytes\":0,\"total_bytes\":0,\"is_self\":true,\"is_static\":true,\"connected\":true,\"blocked\":false,\"last_seen\":0,\"cap_web\":true,\"cap_mdns\":true,\"cap_upnp\":false,\"cap_ping\":true}",
    esc_json(lan_ip), esc_json(self_ip6), esc_json(router_mac), esc_json(self_name), esc_json(tolower(router_host)), esc_json(tolower(router_host)), esc_json(toupper(router_host)), esc_json(toupper(router_host));

  for (mac in all_macs) {
    if (mac == router_mac || !is_unicast_mac(mac)) continue;
    if (op_mode == "repeater" && !(mac in wifi_sta) && !(mac in local_wired_mac)) continue;
    ip = (mac in mac_ip) ? mac_ip[mac] : "";
    if (ip == "" && (mac in lease_ip)) ip = lease_ip[mac];
    if (ip == "" && (mac in mesh_peer_ip)) ip = mesh_peer_ip[mac];
    if (ip == "" && (mac in hist_ip) && hist_ip[mac] ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/) ip = hist_ip[mac];
    if (ip == "" && (mac in ipv6) && !(ipv6[mac] ~ /^fe80:/)) ip = ipv6[mac];
    if (ip == "" || ip == lan_ip || is_ignored_ip(norm_ip(ip)) || (norm_ip(ip) in self_ips)) continue;

    h = (mac in name) ? name[mac] : ((mac in mesh_peer_name) ? mesh_peer_name[mac] : ((ip in ip_name) ? ip_name[ip] : ((ip in netbios_name) ? netbios_name[ip] : ((ip in ip_mdns) ? ip_mdns[ip] : ((mac in hist_name) ? hist_name[mac] : "Device")))));
    pt = (mac in port) ? port[mac] : "WiFi";
    c_ap_id = ""; c_ap_name = ""; c_ap_ip = ""; c_ap_mode = "";
    c_mesh_wifi = 0; c_mesh_wired = 0;
    if (mac in remote_wifi_sta) {
      c_mesh_wifi = 1;
      c_ap_id = remote_ap_id[mac];
      c_ap_name = remote_ap_name[mac];
      c_ap_ip = remote_ap_ip[mac];
      c_ap_mode = remote_ap_mode[mac];
      pt = (c_ap_name != "") ? ("Mesh WiFi (" c_ap_name ")") : "Mesh WiFi";
      is_wifi_dev[mac] = 1;
    } else if (mac in remote_wired_sta) {
      c_mesh_wired = 1;
      c_ap_id = remote_wired_ap_id[mac];
      c_ap_name = remote_wired_ap_name[mac];
      c_ap_ip = remote_wired_ap_ip[mac];
      c_ap_mode = remote_wired_ap_mode[mac];
      pt = (c_ap_name != "") ? (c_ap_name " (" remote_wired_port[mac] ")") : remote_wired_port[mac];
      delete is_wifi_dev[mac];
    } else if (pt == "LAN Switch" || !(mac in port)) {
      pt = "WiFi";
      is_wifi_dev[mac] = 1;
    }
    c_is_wifi = ((mac in is_wifi_dev) || (pt == "WiFi") || (c_mesh_wifi == 1)) ? 1 : 0;
    c_conn_type = c_is_wifi ? "WiFi" : "Ethernet";

    if (mac in mesh_peer_online) {
      is_live = mesh_peer_online[mac] ? 1 : 0;
    } else if (c_is_wifi) {
      is_live = ((mac in wifi_sta) || (mac in remote_wifi_sta) || ((mac in is_reach) && !(ip in failed_ip))) ? 1 : 0;
      if ((ip in failed_ip) && !(mac in wifi_sta) && !(mac in remote_wifi_sta)) is_live = 0;
    } else {
      is_live = ((mac in is_on_bridge) || (mac in is_reach) || (mac in remote_wired_sta)) ? 1 : 0;
      if ((ip in failed_ip) && !(mac in is_on_bridge) && !(mac in remote_wired_sta)) is_live = 0;
    }
    conn_str = is_live ? "true" : "false";

    c_ip6 = (mac in ipv6) ? ipv6[mac] : "";
    c_ip6_list = format_ip6_list_json(mac);
    c_rx = (mac in rx) ? rx[mac] : 0;
    c_tx = (mac in tx) ? tx[mac] : 0;
    if (c_rx == 0 && c_tx == 0 && ((mac in con_rx) || (mac in con_tx))) {
      c_rx = con_rx[mac] + 0;
      c_tx = con_tx[mac] + 0;
    }
    if ((mac in mesh_dl_bytes) && mesh_dl_bytes[mac] > c_rx) c_rx = mesh_dl_bytes[mac];
    if ((mac in mesh_ul_bytes) && mesh_ul_bytes[mac] > c_tx) c_tx = mesh_ul_bytes[mac];
    c_tot = c_rx + c_tx;
    rx_mb = sprintf("%.2f", c_rx / 1048576);
    tx_mb = sprintf("%.2f", c_tx / 1048576);
    tot_mb = sprintf("%.2f", c_tot / 1048576);
    blk = ((mac in is_blk) || (ip in is_blk)) ? "true" : "false";

    v_nm = get_vendor(mac);
    c_rand = is_rand_mac(mac) ? "true" : "false";
    c_band = (mac in wifi_band) ? wifi_band[mac] : "";
    c_sig = (mac in wifi_sig) ? wifi_sig[mac] : "";
    sub(/ dBm$/, "", c_sig);
    c_txr = (mac in wifi_rate) ? wifi_rate[mac] : "";
    c_rxr = (mac in wifi_rx_rate) ? wifi_rx_rate[mac] : "";
    c_ssid = (mac in wifi_ssid) ? wifi_ssid[mac] : "";
    c_csec = (mac in wifi_conn_sec) ? wifi_conn_sec[mac] : 0;
    d_nm = (h != "" && h != "Device") ? tolower(h) ".lan" : "";
    m_nm = (ip in ip_mdns && ip_mdns[ip] != "") ? ip_mdns[ip] : ((h != "" && h != "Device") ? tolower(h) ".local" : "");
    ll_nm = (h != "" && h != "Device") ? toupper(h) : "";
    nb_nm = (ip in netbios_name && netbios_name[ip] != "") ? netbios_name[ip] : ll_nm;
    c_last = (mac in hist_last_seen) ? hist_last_seen[mac] : 0;
    c_caps = (ip in ip_caps && ip_caps[ip] != "") ? ip_caps[ip] : ((mac in mac_caps) ? mac_caps[mac] : "");
    cap_w = (index(c_caps, "W") > 0) ? "true" : "false";
    cap_b = (index(c_caps, "B") > 0 || (ip in ip_mdns && ip_mdns[ip] != "")) ? "true" : "false";
    cap_u = (index(c_caps, "U") > 0) ? "true" : "false";
    cap_p = (index(c_caps, "P") > 0) ? "true" : "false";

    c_st = ((mac in static_mac) || (ip in static_ip)) ? "true" : "false";
    printf ",{\"ip\":\"%s\",\"ipv6\":\"%s\",\"ipv6_list\":%s,\"mac\":\"%s\",\"mac_randomized\":%s,\"is_static\":%s,\"name\":\"%s\",\"port\":\"%s\",\"vendor\":\"%s\",\"band\":\"%s\",\"signal\":\"%s\",\"tx_rate\":\"%s\",\"rx_rate\":\"%s\",\"ssid\":\"%s\",\"connected_sec\":%.0f,\"dns_name\":\"%s\",\"domain\":\"lan\",\"mdns\":\"%s\",\"netbios\":\"%s\",\"llmnr\":\"%s\",\"rx_mb\":\"%s\",\"tx_mb\":\"%s\",\"total_mb\":\"%s\",\"rx_bytes\":%.0f,\"tx_bytes\":%.0f,\"total_bytes\":%.0f,\"connected\":%s,\"blocked\":%s,\"conn_type\":\"%s\",\"is_wifi\":%s,\"ap_id\":\"%s\",\"ap_name\":\"%s\",\"ap_ip\":\"%s\",\"ap_mode\":\"%s\",\"mesh_wifi\":%s,\"mesh_wired\":%s,\"last_seen\":%.0f,\"cap_web\":%s,\"cap_mdns\":%s,\"cap_upnp\":%s,\"cap_ping\":%s}",
      esc_json(ip), esc_json(c_ip6), c_ip6_list, esc_json(mac), c_rand, c_st, esc_json(h), esc_json(pt), esc_json(v_nm), esc_json(c_band), esc_json(c_sig), esc_json(c_txr), esc_json(c_rxr), esc_json(c_ssid), c_csec, esc_json(d_nm), esc_json(m_nm), esc_json(nb_nm), esc_json(ll_nm), rx_mb, tx_mb, tot_mb, c_rx, c_tx, c_tot, conn_str, blk, c_conn_type, (c_is_wifi ? "true" : "false"), esc_json(c_ap_id), esc_json(c_ap_name), esc_json(c_ap_ip), esc_json(c_ap_mode), (c_mesh_wifi ? "true" : "false"), (c_mesh_wired ? "true" : "false"), c_last, cap_w, cap_b, cap_u, cap_p;
  }

  if (op_mode == "router" || op_mode == "wisp") {
    for (hmac in hist_ip) {
      hip = hist_ip[hmac];
      hname = (hmac in hist_name) ? hist_name[hmac] : "Device";
      if (hmac != "" && is_unicast_mac(hmac) && !(hmac in all_macs) && hip != "" && hip != lan_ip && hmac != router_mac && !is_ignored_ip(norm_ip(hip)) && !(norm_ip(hip) in self_ips)) {
        all_macs[hmac] = 1;
        blk = ((hmac in is_blk) || (hip in is_blk)) ? "true" : "false";
        pt = (hmac in port) ? port[hmac] : ((hmac in hist_port && hist_port[hmac] != "") ? hist_port[hmac] : "LAN");
        h_rx = (hmac in rx) ? rx[hmac] : 0;
        h_tx = (hmac in tx) ? tx[hmac] : 0;
        h_tot = h_rx + h_tx;
        rx_mb = sprintf("%.2f", h_rx / 1048576);
        tx_mb = sprintf("%.2f", h_tx / 1048576);
        tot_mb = sprintf("%.2f", h_tot / 1048576);
        v_nm = get_vendor(hmac);
        d_nm = (hname != "" && hname != "Device") ? tolower(hname) ".lan" : "";
        m_nm = (hip in ip_mdns && ip_mdns[hip] != "") ? ip_mdns[hip] : ((hname != "" && hname != "Device") ? tolower(hname) ".local" : "");
        ll_nm = (hname != "" && hname != "Device") ? toupper(hname) : "";
        nb_nm = (hip in netbios_name && netbios_name[hip] != "") ? netbios_name[hip] : ll_nm;
        c_last = (hmac in hist_last_seen) ? hist_last_seen[hmac] : 0;
        c_caps = (hip in ip_caps && ip_caps[hip] != "") ? ip_caps[hip] : ((hmac in mac_caps) ? mac_caps[hmac] : "");
        cap_w = (index(c_caps, "W") > 0) ? "true" : "false";
        cap_b = (index(c_caps, "B") > 0 || (hip in ip_mdns && ip_mdns[hip] != "")) ? "true" : "false";
        cap_u = (index(c_caps, "U") > 0) ? "true" : "false";
        cap_p = "false";
        h_st = ((hmac in static_mac) || (hip in static_ip)) ? "true" : "false";
        printf ",{\"ip\":\"%s\",\"ipv6\":\"\",\"ipv6_list\":[],\"mac\":\"%s\",\"is_static\":%s,\"name\":\"%s\",\"port\":\"%s\",\"vendor\":\"%s\",\"dns_name\":\"%s\",\"domain\":\"lan\",\"mdns\":\"%s\",\"netbios\":\"%s\",\"llmnr\":\"%s\",\"rx_mb\":\"%s\",\"tx_mb\":\"%s\",\"total_mb\":\"%s\",\"rx_bytes\":%.0f,\"tx_bytes\":%.0f,\"total_bytes\":%.0f,\"connected\":false,\"blocked\":%s,\"status\":\"disconnected\",\"last_seen\":%.0f,\"cap_web\":%s,\"cap_mdns\":%s,\"cap_upnp\":%s,\"cap_ping\":%s}",
          esc_json(hip), esc_json(hmac), h_st, esc_json(hname), esc_json(pt), esc_json(v_nm), esc_json(d_nm), esc_json(m_nm), esc_json(nb_nm), esc_json(ll_nm), rx_mb, tx_mb, tot_mb, h_rx, h_tx, h_tot, blk, c_last, cap_w, cap_b, cap_u, cap_p;
      }
    }
  }

  for (bi = 1; bi <= blk_cnt; bi++) {
    bline = blk_lines[bi];
    bip = ""; bmac = ""; bname = "Blocked Device";
    nb = split(bline, bp, "\"");
    for (k = 1; k <= nb; k++) {
      if (bp[k] == "ip") bip = bp[k+2];
      if (bp[k] == "mac") bmac = tolower(bp[k+2]);
      if (bp[k] == "name") bname = bp[k+2];
    }
    if (bmac != "" && !(bmac in all_macs) && bmac != router_mac) {
      all_macs[bmac] = 1;
      v_nm = get_vendor(bmac);
      d_nm = (bname != "" && bname != "Device" && bname != "Blocked Device") ? tolower(bname) ".lan" : "";
      m_nm = (bip in ip_mdns && ip_mdns[bip] != "") ? ip_mdns[bip] : ((bname != "" && bname != "Device" && bname != "Blocked Device") ? tolower(bname) ".local" : "");
      ll_nm = (bname != "" && bname != "Device" && bname != "Blocked Device") ? toupper(bname) : "";
      nb_nm = (bip in netbios_name && netbios_name[bip] != "") ? netbios_name[bip] : ll_nm;
      c_last = (bmac in hist_last_seen) ? hist_last_seen[bmac] : 0;
      b_st = ((bmac in static_mac) || (bip in static_ip)) ? "true" : "false";
      printf ",{\"ip\":\"%s\",\"ipv6\":\"\",\"ipv6_list\":[],\"mac\":\"%s\",\"is_static\":%s,\"name\":\"%s\",\"port\":\"LAN\",\"vendor\":\"%s\",\"dns_name\":\"%s\",\"domain\":\"lan\",\"mdns\":\"%s\",\"netbios\":\"%s\",\"llmnr\":\"%s\",\"rx_mb\":\"0.00\",\"tx_mb\":\"0.00\",\"total_mb\":\"0.00\",\"rx_bytes\":0,\"tx_bytes\":0,\"total_bytes\":0,\"connected\":false,\"blocked\":true,\"status\":\"blocked\",\"last_seen\":%.0f,\"cap_web\":false,\"cap_mdns\":false,\"cap_upnp\":false,\"cap_ping\":false}",
        esc_json(bip), esc_json(bmac), b_st, esc_json(bname), esc_json(v_nm), esc_json(d_nm), esc_json(m_nm), esc_json(nb_nm), esc_json(ll_nm), c_last;
    }
  }

  printf "]";
}
