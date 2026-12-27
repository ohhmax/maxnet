#!/usr/bin/env bash
# ==============================================================================
# MAXNET Router OS — build_firmware
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
# ==============================================================================
# MAXNET OPENWRT LOCAL MULTI-DEVICE FIRMWARE BUILD ENGINE
# Supports both Qualcomm (JIDU6911/6811/6711/6611/6411/6111) and MediaTek (JIDU6801/6401/6601/6701/6201/6101/6j01)
# Usage:
#   ./build_firmware.sh qualcommbe   (or jidu6811 / jidu6911)
#   ./build_firmware.sh mediatek     (or jidu6801 / jidu6401)
# ==============================================================================
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
python3 "${SCRIPT_DIR}/scripts/check_headers.py"
BASE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
CUSTOM_DIR="${SCRIPT_DIR}"
BUILD_DIR="${BASE_DIR}/openwrt"

REQ_TARGET="${1:-qualcommbe}"
MAXNET_VERSION="${MAXNET_VERSION:-v3.7.71}"
MAXNET_BUILD="${MAXNET_BUILD:-71}"
MAXNET_CHANNEL="${MAXNET_CHANNEL:-stable}"
MAXNET_TAG="${MAXNET_TAG:-${MAXNET_VERSION}-b${MAXNET_BUILD}}"

case "$REQ_TARGET" in
    *6801*|*6401*|*6601*|*6701*|*6201*|*6101*|*6j01*|*mediatek*|*filogic*)
        TARGET_ARCH="mediatek"
        TARGET_NAME="MediaTek Filogic (JIDU6801 / JIDU6401 / JIDU6601 / JIDU6701 / JIDU6201 / JIDU6101 / JIDU6J01)"
        BIN_SUBDIR="bin/targets/mediatek/filogic"
        ;;
    *)
        TARGET_ARCH="qualcommbe"
        TARGET_NAME="Qualcomm IPQ95xx (JIDU6911 / JIDU6811 / JIDU6711 / JIDU6611 / JIDU6411 / JIDU6111)"
        BIN_SUBDIR="bin/targets/qualcommbe/ipq95xx"
        ;;
esac

echo "========================================================"
echo " [*] MAXNET OPENWRT FIRMWARE BUILD ENGINE"
echo " [*] Selected Architecture: ${TARGET_NAME}"
echo "========================================================"

if [ ! -d "${BUILD_DIR}/.git" ]; then
    echo "[*] Cloning OpenWrt shallow repository..."
    git clone --depth 1 https://github.com/openwrt/openwrt.git "${BUILD_DIR}"
fi

cd "${BUILD_DIR}"

echo "[*] Compiling verified modern MAXNET UI..."
if [ -d "${CUSTOM_DIR}/frontend" ]; then
    (
        cd "${CUSTOM_DIR}/frontend"
        npm run build
    )

    DIST_INDEX="${CUSTOM_DIR}/files/www/dist/index.html"
    if [ ! -s "${DIST_INDEX}" ] || [ ! -d "${CUSTOM_DIR}/files/www/dist/assets" ]; then
        echo "[!] CRITICAL ERROR: Frontend build produced invalid or missing dist artifacts!"
        exit 1
    fi

    INDEX_SIZE=$(stat -c%s "${DIST_INDEX}" 2>/dev/null || stat -f%z "${DIST_INDEX}")
    if [ "${INDEX_SIZE}" -lt 1000 ]; then
        echo "[!] CRITICAL ERROR: dist/index.html size (${INDEX_SIZE}B) indicates incomplete skeleton!"
        exit 1
    fi

    echo "[*] Syncing verified modern distribution into files/www/..."
    rm -rf "${CUSTOM_DIR}/files/www/assets"
    cp -a "${CUSTOM_DIR}/files/www/dist/." "${CUSTOM_DIR}/files/www/"
fi

echo "[*] Normalizing overlay permissions (0755 for CGI/scripts/dirs, 0644 for assets)..."
chmod -R 0755 "${CUSTOM_DIR}/files/www/cgi-bin"
chmod 0755 "${CUSTOM_DIR}/files/www/cgi-bin/"* "${CUSTOM_DIR}/files/etc/init.d/"* "${CUSTOM_DIR}/files/etc/uci-defaults/"* "${CUSTOM_DIR}/files/etc/hotplug.d/"*/* "${CUSTOM_DIR}/files/usr/bin/"* "${CUSTOM_DIR}/files/usr/sbin/"* "${CUSTOM_DIR}/files/usr/lib/maxnet/"*.sh 2>/dev/null || true
find "${CUSTOM_DIR}/files/www" -type d -exec chmod 0755 {} +
find "${CUSTOM_DIR}/files/www" -type f \( -name "*.html" -o -name "*.js" -o -name "*.css" -o -name "*.svg" -o -name "*.gz" \) -exec chmod 0644 {} +

cp -a "${CUSTOM_DIR}/files" "${BUILD_DIR}/"
rm -rf "${BUILD_DIR}/files/www/dist"

if [ "$TARGET_ARCH" = "qualcommbe" ]; then
    echo "[*] Syncing Qualcomm IPQ95xx DTS files & patches..."
    mkdir -p "${BUILD_DIR}/target/linux/qualcommbe/dts/qcom/" "${BUILD_DIR}/target/linux/qualcommbe/patches-6.18/" "${BUILD_DIR}/package/kernel/mac80211/patches/ath11k/"
    if [ -d "${CUSTOM_DIR}/package/kernel/mac80211/patches/ath11k" ]; then
        cp -f "${CUSTOM_DIR}/package/kernel/mac80211/patches/ath11k/"*.patch "${BUILD_DIR}/package/kernel/mac80211/patches/ath11k/"
    fi
    if [ -f "${BUILD_DIR}/target/linux/qualcommbe/ipq95xx/config-default" ]; then
        cp -f "${CUSTOM_DIR}/target/linux/qualcommbe/patches-6.18/"* "${BUILD_DIR}/target/linux/qualcommbe/patches-6.18/"
        if ls "${BUILD_DIR}/target/linux/qualcommbe/patches-6.18/"0370-*.patch >/dev/null 2>&1 && ls "${BUILD_DIR}/target/linux/qualcommbe/patches-6.18/"0901-*.patch >/dev/null 2>&1; then
            sed -i '/^--- a\/drivers\/net\/ethernet\/qualcomm\/ppe\/edma_tx\.c/,$d' "${BUILD_DIR}/target/linux/qualcommbe/patches-6.18/"0901-*.patch
        fi
        for cfg in CONFIG_PSTORE=y CONFIG_PSTORE_COMPRESS=y CONFIG_PSTORE_CONSOLE=y CONFIG_PSTORE_DEFLATE_COMPRESS=y CONFIG_PSTORE_PMSG=y CONFIG_PSTORE_RAM=y CONFIG_REED_SOLOMON=y CONFIG_REED_SOLOMON_DEC8=y CONFIG_REED_SOLOMON_ENC8=y; do
            grep -q "^${cfg}$" "${BUILD_DIR}/target/linux/qualcommbe/config-6.18" || echo "$cfg" >> "${BUILD_DIR}/target/linux/qualcommbe/config-6.18"
        done
        # Ensure non-secure qcom_q6v5_wcss driver stays enabled for jio/jiorouter qcom,ipq9574-wcss-pil (2.4GHz Wi-Fi)
        sed -i 's/^# CONFIG_QCOM_Q6V5_WCSS is not set$/CONFIG_QCOM_Q6V5_WCSS=y/' "${BUILD_DIR}/target/linux/qualcommbe/config-6.18"
        grep -q '^CONFIG_QCOM_Q6V5_WCSS=y$' "${BUILD_DIR}/target/linux/qualcommbe/config-6.18" || echo 'CONFIG_QCOM_Q6V5_WCSS=y' >> "${BUILD_DIR}/target/linux/qualcommbe/config-6.18"
        if [ ! -f "${BUILD_DIR}/target/linux/qualcommbe/dts/ipq9554-jiorouter-ax6000-jidu6j11.dtsi" ]; then
            cp -r "${CUSTOM_DIR}/target/linux/qualcommbe/dts/"* "${BUILD_DIR}/target/linux/qualcommbe/dts/"
            cp -r "${CUSTOM_DIR}/target/linux/qualcommbe/ipq95xx/"* "${BUILD_DIR}/target/linux/qualcommbe/ipq95xx/"
        else
            # Always supply updated jidu6j11 + legacy jio_jidu6811/6911 DTS/DTSI (gpio45=HIGH), extra SKU DTS (e.g. 6711), and exact-SKU platform.sh
            cp -f "${CUSTOM_DIR}/target/linux/qualcommbe/dts/"ipq9574-jidu*.dts* "${CUSTOM_DIR}/target/linux/qualcommbe/dts/ipq9554-jiorouter-ax6000-jidu6j11.dtsi" "${CUSTOM_DIR}/target/linux/qualcommbe/dts/"ipq9554-jiorouter-ax6000-jidu6j11-*.dts "${BUILD_DIR}/target/linux/qualcommbe/dts/" 2>/dev/null || true
            mkdir -p "${BUILD_DIR}/target/linux/qualcommbe/ipq95xx/base-files/lib/upgrade"
            cp -f "${CUSTOM_DIR}/target/linux/qualcommbe/ipq95xx/base-files/lib/upgrade/platform.sh" "${BUILD_DIR}/target/linux/qualcommbe/ipq95xx/base-files/lib/upgrade/platform.sh"
        fi
    else
        cp -r "${CUSTOM_DIR}/target/linux/qualcommbe/"* "${BUILD_DIR}/target/linux/qualcommbe/"
        if [ -f "${BUILD_DIR}/target/linux/qualcommbe/config-6.18" ]; then
            sed -i 's/^# CONFIG_QCOM_Q6V5_WCSS is not set$/CONFIG_QCOM_Q6V5_WCSS=y/' "${BUILD_DIR}/target/linux/qualcommbe/config-6.18"
            grep -q '^CONFIG_QCOM_Q6V5_WCSS=y$' "${BUILD_DIR}/target/linux/qualcommbe/config-6.18" || echo 'CONFIG_QCOM_Q6V5_WCSS=y' >> "${BUILD_DIR}/target/linux/qualcommbe/config-6.18"
        fi
    fi

    echo "[*] Stripping debug symbols in target config-6.18..."
    sed -i 's/CONFIG_DEBUG_INFO=y/# CONFIG_DEBUG_INFO is not set\nCONFIG_DEBUG_INFO_NONE=y/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true
    sed -i 's/CONFIG_DEBUG_BUGVERBOSE=y/# CONFIG_DEBUG_BUGVERBOSE is not set/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true
    sed -i 's/CONFIG_LOCK_DEBUGGING_SUPPORT=y/# CONFIG_LOCK_DEBUGGING_SUPPORT is not set/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true
    sed -i 's/CONFIG_ARM64_PTR_AUTH=y/# CONFIG_ARM64_PTR_AUTH is not set/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true
    sed -i 's/CONFIG_ARM64_PTR_AUTH_KERNEL=y/# CONFIG_ARM64_PTR_AUTH_KERNEL is not set/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true
    sed -i 's/CONFIG_ARM64_GCS=y/# CONFIG_ARM64_GCS is not set/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true
    sed -i 's/CONFIG_ARM64_SVE=y/# CONFIG_ARM64_SVE is not set/g' target/linux/qualcommbe/config-6.18 2>/dev/null || true

    echo "[*] Registering Qualcomm IPQ95xx device profiles..."
    python3 "${CUSTOM_DIR}/.github/scripts/add_device.py" target/linux/qualcommbe/image/ipq95xx.mk
elif [ "$TARGET_ARCH" = "mediatek" ]; then
    echo "[*] Removing unused Qualcomm BDF blobs from MediaTek overlay..."
    rm -rf "${BUILD_DIR}/files/lib/firmware/ath11k" "${BUILD_DIR}/files/lib/firmware/IPQ9574"
    echo "[*] Syncing MediaTek Filogic DTS files & patches..."
    mkdir -p "${BUILD_DIR}/target/linux/mediatek/dts/" "${BUILD_DIR}/target/linux/mediatek/patches-6.18/"
    cp -r "${CUSTOM_DIR}/target/linux/mediatek/"* "${BUILD_DIR}/target/linux/mediatek/"

    echo "[*] Registering MediaTek Filogic device profiles..."
    python3 "${CUSTOM_DIR}/.github/scripts/add_device_mediatek.py" target/linux/mediatek/image/filogic.mk
fi

echo "[*] Updating and installing OpenWrt package feeds..."
./scripts/feeds update -a
./scripts/feeds install -a

rm -rf tmp

NOW=$(date -u "+%Y-%m-%d %H:%M UTC")
echo "[*] Stamping version ${MAXNET_VERSION} #${MAXNET_BUILD} (${MAXNET_TAG}, ${MAXNET_CHANNEL})..."
sed -i "s/VERSION_PLACEHOLDER/${MAXNET_VERSION}/g" files/etc/banner package/base-files/files/etc/banner 2>/dev/null || true
sed -i "s/#BUILD_NUM_PLACEHOLDER/#${MAXNET_BUILD}/g" files/etc/banner package/base-files/files/etc/banner 2>/dev/null || true
sed -i "s/BUILD_TIMESTAMP_PLACEHOLDER/${NOW}/g" files/etc/banner package/base-files/files/etc/banner 2>/dev/null || true

mkdir -p files/etc package/base-files/files/etc
echo "VERSION=${MAXNET_VERSION}" > files/etc/maxnet_version
echo "BUILD=${MAXNET_BUILD}" >> files/etc/maxnet_version
echo "TAG=${MAXNET_TAG}" >> files/etc/maxnet_version
echo "CHANNEL=${MAXNET_CHANNEL}" >> files/etc/maxnet_version
echo "BUILD_TIMESTAMP=${NOW}" >> files/etc/maxnet_version
cp -f files/etc/maxnet_version package/base-files/files/etc/maxnet_version 2>/dev/null || true

echo "[*] Configuring .config for ${TARGET_ARCH}..."
python3 "${CUSTOM_DIR}/.github/scripts/write_config.py" .config --target "$TARGET_ARCH"
make defconfig
python3 "${CUSTOM_DIR}/.github/scripts/write_config.py" .config --target "$TARGET_ARCH"
make defconfig
if [ "$TARGET_ARCH" = "qualcommbe" ]; then
    grep -q '^CONFIG_QCOM_Q6V5_WCSS=y$' target/linux/qualcommbe/config-6.18 || {
        echo "[!] ERROR: CONFIG_QCOM_Q6V5_WCSS=y missing from target/linux/qualcommbe/config-6.18; 2.4GHz Wi-Fi would fail!" >&2
        exit 1
    }
fi

echo "[*] Downloading sources..."
make download -j$(nproc)

echo "[*] Compiling OpenWrt Firmware for ${TARGET_NAME}..."
make -j$(nproc) || make -j1 V=s
if [ "$TARGET_ARCH" = "qualcommbe" ]; then
    grep -q '^CONFIG_QCOM_Q6V5_WCSS=y$' build_dir/target-*/linux-qualcommbe_ipq95xx/linux-6.18.*/.config || {
        echo "[!] ERROR: CONFIG_QCOM_Q6V5_WCSS=y missing from IPQ95xx kernel .config; 2.4GHz Wi-Fi would fail!" >&2
        exit 1
    }
fi

echo "========================================================"
echo " [+] BUILD COMPLETE! Binaries located in:"
echo "      ${BUILD_DIR}/${BIN_SUBDIR}/"
echo "========================================================"
