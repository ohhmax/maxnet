/*
 * ==============================================================================
 * MAXNET ENTERPRISE PASSWORD VERIFICATION UTILITY (C REFERENCE SOURCE)
 * Cryptographic Shadow Password Verification
 * Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
 *
 * Compilation (ARM64 OpenWrt musl, hardened):
 *   aarch64-openwrt-linux-musl-gcc -O2 -Wall -Wextra -fPIE -pie \
 *     -fstack-protector-strong -D_FORTIFY_SOURCE=2 \
 *     -Wl,-z,relro,-z,now,-z,noexecstack checkpass.c -lcrypt -o checkpass
 *   aarch64-openwrt-linux-musl-strip --strip-all checkpass
 * ==============================================================================
 */

#define _XOPEN_SOURCE 700
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <shadow.h>
#include <crypt.h>

static void secure_wipe(void *ptr, size_t len) {
    volatile unsigned char *p = (volatile unsigned char *)ptr;
    while (len--) {
        *p++ = 0;
    }
}

static int ct_streq(const char *a, const char *b) {
    size_t la = strlen(a);
    size_t lb = strlen(b);
    size_t maxl = la > lb ? la : lb;
    unsigned char diff = (unsigned char)(la != lb);
    for (size_t i = 0; i < maxl; i++) {
        unsigned char ca = i < la ? (unsigned char)a[i] : 0;
        unsigned char cb = i < lb ? (unsigned char)b[i] : 0;
        diff |= (unsigned char)(ca ^ cb);
    }
    return diff == 0;
}

int main(int argc, char *argv[]) {
    char pass_buf[512];
    const char *username = NULL;
    const char *password = NULL;
    int rc = 1;

    if (argc == 3 && strcmp(argv[1], "--stdin") == 0) {
        username = argv[2];
        size_t n = fread(pass_buf, 1, sizeof(pass_buf), stdin);
        if (n == 0 || ferror(stdin)) {
            goto done;
        }
        /* Reject oversized passwords (> 511 bytes) instead of silently truncating */
        if (n >= sizeof(pass_buf)) {
            goto done;
        }
        /* Strip trailing CR/LF so printf '%s' or '%s\n' both work cleanly */
        while (n > 0 && (pass_buf[n - 1] == '\n' || pass_buf[n - 1] == '\r')) {
            n--;
        }
        pass_buf[n] = '\0';
        password = pass_buf;
    } else {
        fprintf(stderr, "Usage: %s --stdin <username>\n", argv[0]);
        return 1;
    }

    if (!username || username[0] == '\0' || !password || password[0] == '\0') {
        goto done;
    }

    struct spwd *sp = getspnam(username);
    if (!sp || !sp->sp_pwdp) {
        goto done;
    }

    /* Fail closed on disabled, locked, or invalid shadow hash */
    if (sp->sp_pwdp[0] == '\0' || sp->sp_pwdp[0] == '!' ||
        sp->sp_pwdp[0] == '*' || strlen(sp->sp_pwdp) < 6) {
        goto done;
    }

    char *encrypted = crypt(password, sp->sp_pwdp);
    if (!encrypted) {
        goto done;
    }

    if (ct_streq(encrypted, sp->sp_pwdp)) {
        rc = 0;
    }

done:
    secure_wipe(pass_buf, sizeof(pass_buf));
    return rc;
}
