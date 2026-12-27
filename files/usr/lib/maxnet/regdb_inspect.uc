#!/usr/bin/ucode
// MAXNET Router OS — regdb_inspect
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
// MAXNET Read-Only Binary Regulatory Database Inspector (RGDB v19/v20)
// Parses /lib/firmware/regulatory.db without mutating regulatory state.

import * as fs from 'fs';

let cc = uc(trim(ARGV[0] || '00'));
let db_path = ARGV[1] || '/lib/firmware/regulatory.db';
let list_mode = (ARGV[0] == '--list');

let buf = fs.readfile(db_path);
if (!buf || length(buf) < 12) {
	printf('{"found":false,"error":%J}\n', 'cannot read ' + db_path);
	exit(1);
}

function u16(o) {
	return ((ord(buf, o) & 0xff) << 8) | (ord(buf, o + 1) & 0xff);
}

function u32(o) {
	return ((ord(buf, o) & 0xff) << 24) | ((ord(buf, o + 1) & 0xff) << 16) |
	       ((ord(buf, o + 2) & 0xff) << 8) | (ord(buf, o + 3) & 0xff);
}

let magic = u32(0);
let ver = u32(4);
if (magic != 0x52474442) {
	printf('{"found":false,"error":"invalid regulatory.db magic"}\n');
	exit(1);
}
if (ver != 19 && ver != 20) {
	printf('{"found":false,"db_version":%d,"error":"unsupported regulatory.db version"}\n', ver);
	exit(1);
}

let dfs_names = [ 'UNSET', 'FCC', 'ETSI', 'JP' ];
let blen = length(buf);

if (list_mode) {
	let codes = [];
	for (let p = 8; p + 4 <= blen; p += 4) {
		let c1 = ord(buf, p);
		let c2 = ord(buf, p + 1);
		if (c1 == 0 && c2 == 0)
			break;
		push(codes, chr(c1) + chr(c2));
	}
	printf('%J\n', { db_version: ver, countries: codes });
	exit(0);
}

for (let p = 8; p + 4 <= blen; p += 4) {
	let c1 = ord(buf, p);
	let c2 = ord(buf, p + 1);
	if (c1 == 0 && c2 == 0)
		break;
	let code = chr(c1) + chr(c2);
	if (code != cc)
		continue;

	let co = u16(p + 2) << 2;
	if (co + 4 > blen) {
		printf('{"found":false,"country":%J,"error":"corrupt collection offset"}\n', cc);
		exit(1);
	}

	let clen = ord(buf, co);
	if (clen < 3 || co + clen > blen) {
		printf('{"found":false,"country":%J,"error":"corrupt collection header"}\n', cc);
		exit(1);
	}
	let nr = ord(buf, co + 1);
	let dfs_idx = ord(buf, co + 2) & 0x03;
	let ro = co + clen + (clen & 1);
	if (ro > blen) {
		printf('{"found":false,"country":%J,"error":"corrupt rule list offset"}\n', cc);
		exit(1);
	}
	let rules = [];

	for (let i = 0; i < nr; i++) {
		let ptr_off = ro + (i * 2);
		if (ptr_off + 2 > blen)
			break;
		let rp = u16(ptr_off) << 2;
		if (rp + 1 > blen)
			continue;
		let rlen = ord(buf, rp);
		if (rlen < 16 || rp + rlen > blen)
			continue;

		let flags = ord(buf, rp + 1);
		let eirp = u16(rp + 2);
		let s_khz = u32(rp + 4);
		let e_khz = u32(rp + 8);
		let bw_khz = u32(rp + 12);
		let cac_timeout = (rlen >= 18) ? u16(rp + 16) : 0;

		push(rules, {
			start_khz: s_khz,
			end_khz: e_khz,
			start_mhz: int(s_khz / 1000),
			end_mhz: int(e_khz / 1000),
			max_bw_khz: bw_khz,
			max_bw_mhz: int(bw_khz / 1000),
			max_eirp_cbm: eirp,
			max_eirp_dbm: int(eirp / 100),
			cac_timeout: cac_timeout,
			flags: flags,
			flags_hex: sprintf('0x%02x', flags),
			no_ofdm: (flags & 1) != 0,
			no_outdoor: (flags & 2) != 0,
			dfs: (flags & 4) != 0,
			no_ir: (flags & 8) != 0,
			auto_bw: (flags & 16) != 0
		});
	}

	printf('%J\n', {
		found: true,
		country: cc,
		db_version: ver,
		dfs_region: dfs_names[dfs_idx] ?? 'UNSET',
		dfs_region_code: dfs_idx,
		rules: rules
	});
	exit(0);
}

printf('%J\n', {
	found: false,
	country: cc,
	db_version: ver,
	dfs_region: 'UNSET',
	rules: []
});
exit(0);
