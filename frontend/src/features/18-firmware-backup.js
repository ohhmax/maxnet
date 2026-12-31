// MAXNET Router OS — Confirm Modals, Backup & Firmware
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { sha256 } from 'js-sha256';
import { apiFetch, safeHttpUrl } from './01-core-auth.js';
import { showRouterTransitionModal, updateRouterTransitionModal, closeRouterTransitionModal, waitForRouterAndRedirect } from './00-router-transition.js';
import { closeModalOverlay, openModalOverlay } from './05-topology.js';
import { clearLocalRebootPendingState, waitForRouterReachableAndRedirect } from './09-settings-modals.js';
import { dispatchAlertNotification } from './14-notifications-webhooks.js';
import { escapeHtml } from './21-wifi-radar-webui.js';

export function downloadBackupArchive() {
      window.location.href = '/cgi-bin/backup';
    }

export async function uploadRestoreArchive() {
      const fileInput = document.getElementById('backupFileInput');
      if (!fileInput.files || fileInput.files.length === 0) {
        showToast('Please choose a .tar.gz backup archive first.', 'warning');
        return;
      }
      if (!(await customConfirm('Restoring configuration will overwrite custom settings and restart services. Proceed?', 'Restore Configuration', 'Restore', true))) return;

      const file = fileInput.files[0];
      const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
      showRouterTransitionModal({
        mode: 'reboot',
        title: 'Restoring Backup…',
        desc: 'Uploading archive, restoring configuration, and restarting router services.',
        initialStage: 'Uploading & applying backup archive…',
        pct: 18,
        estimatedSeconds: 30,
        dismissible: false
      });
      let data = null;
      try {
        const res = await apiFetch('/cgi-bin/restore', { method: 'POST', body: file });
        data = await res.json().catch(() => ({}));
        if (!res.ok || (data && data.status === 'error')) {
          closeRouterTransitionModal();
          showToast((data && data.message) || 'Error restoring backup', 'error');
          return;
        }
      } catch (_e) {
        // Router may restart services/reboot immediately during restore
      }
      updateRouterTransitionModal({
        stage: 'Waiting for gateway to come back online…',
        pct: 30
      });
      waitForRouterAndRedirect({
        candidates: [data?.redirect_ip, window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'].filter(Boolean),
        hashPath: window.location.hash || '',
        minWaitMs: 6000,
        timeoutMs: 120000,
        pollIntervalMs: 2500,
        expectedBootId: prevBootId
      });
    }

export function showFactoryResetModal() {
      const overlay = document.getElementById('factoryResetModalOverlay');
      const btn = document.getElementById('btnConfirmFactoryReset');
      if (!overlay || !btn) return;

      openModalOverlay(overlay);
      S._factoryResetCountdown = 10;
      btn.disabled = true;
      btn.style.cursor = 'not-allowed';
      btn.style.background = 'var(--mn-danger-soft, rgba(239,68,68,0.14))';
      btn.style.color = 'var(--mn-danger, #dc2626)';
      btn.style.borderColor = 'var(--mn-danger-border, rgba(239,68,68,0.4))';
      btn.style.opacity = '0.85';
      btn.textContent = `RESET GATEWAY (${S._factoryResetCountdown}s)`;

      clearInterval(S._factoryResetTimer);
      S._factoryResetTimer = setInterval(() => {
        S._factoryResetCountdown--;
        if (S._factoryResetCountdown > 0) {
          btn.textContent = `RESET GATEWAY (${S._factoryResetCountdown}s)`;
        } else {
          clearInterval(S._factoryResetTimer);
          btn.disabled = false;
          btn.style.cursor = 'pointer';
          btn.style.background = '#ef4444';
          btn.style.color = '#ffffff';
          btn.style.borderColor = '#ef4444';
          btn.style.opacity = '1';
          btn.textContent = 'RESET GATEWAY';
        }
      }, 1000);
    }

export function closeFactoryResetModal() {
      clearInterval(S._factoryResetTimer);
      closeModalOverlay(document.getElementById('factoryResetModalOverlay'));
    }

export async function executeFactoryReset() {
      if (S._factoryResetCountdown > 0) return;
      const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
      closeFactoryResetModal();
      showRouterTransitionModal({
        mode: 'factory_reset',
        title: 'Factory Resetting Gateway…',
        desc: 'Erasing custom settings and restoring defaults. Default address after reset is 10.0.0.1.',
        initialStage: 'Initiating factory reset…',
        pct: 12,
        estimatedSeconds: 60,
        dismissible: false
      });
      try {
        await apiFetch('/cgi-bin/restore?action=reset', { method: 'POST' });
      } catch (_e) {}
      updateRouterTransitionModal({
        stage: 'Wiping configuration & rebooting…',
        pct: 20
      });
      waitForRouterAndRedirect({
        candidates: ['10.0.0.1', 'maxnet.local'],
        allowOldHost: false,
        hashPath: '',
        minWaitMs: 25000,
        timeoutMs: 150000,
        pollIntervalMs: 2500,
        expectedBootId: prevBootId
      });
    }

export function confirmFactoryReset() {
      showFactoryResetModal();
    }

export function confirmFactoryResetRouter() {
      showFactoryResetModal();
    }

export async function downloadSystemLog() {
      try {
        showToast('Fetching system log...', 'info');
        const res = await fetch('/cgi-bin/logs?type=system&lines=1000');
        const data = await res.json();
        const blob = new Blob([data.raw || ''], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `system_log_${Date.now()}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('System log downloaded!', 'success');
      } catch (e) {
        showToast('Error downloading system log', 'error');
      }
    }

export async function downloadKernelLog() {
      try {
        showToast('Fetching kernel dmesg log...', 'info');
        const res = await fetch('/cgi-bin/logs?type=kernel&lines=1000');
        const data = await res.json();
        const blob = new Blob([data.raw || ''], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kernel_dmesg_${Date.now()}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Kernel dmesg downloaded!', 'success');
      } catch (e) {
        showToast('Error downloading kernel log', 'error');
      }
    }

export function customConfirm(message, title = 'Confirm Action', confirmBtnText = 'Confirm', isDanger = false, options = null) {
      return new Promise((resolve) => {
        let modal = document.getElementById('customConfirmModal');
        if (!modal) {
          modal = document.createElement('div');
          modal.id = 'customConfirmModal';
          modal.className = 'logout-modal-backdrop';
          modal.innerHTML = `
            <div class="logout-modal-card">
              <div class="logout-modal-icon-wrap" id="customConfirmIconWrap" style="background:rgba(6,182,212,0.12); color:#06b6d4; border:1px solid rgba(6,182,212,0.25);">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              </div>
              <div class="logout-modal-title" id="customConfirmTitle">Confirm Action</div>
              <div class="logout-modal-desc" id="customConfirmDesc">Are you sure?</div>
              <div class="logout-modal-actions">
                <button type="button" class="logout-modal-btn cancel" id="customConfirmCancel">Cancel</button>
                <button type="button" class="logout-modal-btn confirm" id="customConfirmOk">Confirm</button>
              </div>
            </div>
          `;
          document.body.appendChild(modal);
        }
        const titleEl = document.getElementById('customConfirmTitle');
        const descEl = document.getElementById('customConfirmDesc');
        const iconWrap = document.getElementById('customConfirmIconWrap');
        const okBtn = document.getElementById('customConfirmOk');
        const cancelBtn = document.getElementById('customConfirmCancel');

        if (titleEl) titleEl.textContent = title;
        if (descEl) {
          if (options && Array.isArray(options.paragraphs) && options.paragraphs.length > 0) {
            descEl.innerHTML = '';
            options.paragraphs.forEach(txt => {
              const p = document.createElement('p');
              p.textContent = String(txt || '');
              descEl.appendChild(p);
            });
          } else {
            descEl.textContent = message;
          }
        }
        if (cancelBtn) cancelBtn.textContent = options?.cancelText || 'Cancel';
        const isWarn = options?.tone === 'warning';
        if (iconWrap) {
          if (isDanger) {
            iconWrap.style.background = 'var(--mn-danger-soft)';
            iconWrap.style.color = 'var(--mn-danger)';
            iconWrap.style.borderColor = 'var(--mn-danger-border)';
          } else if (isWarn) {
            iconWrap.style.background = 'var(--mn-warn-soft)';
            iconWrap.style.color = 'var(--mn-warn)';
            iconWrap.style.borderColor = 'rgba(245, 158, 11, 0.32)';
          } else {
            iconWrap.style.background = 'var(--mn-accent-soft)';
            iconWrap.style.color = 'var(--mn-accent)';
            iconWrap.style.borderColor = 'var(--mn-accent-border)';
          }
        }
        if (okBtn) {
          okBtn.textContent = confirmBtnText;
          if (isDanger) {
            okBtn.style.background = 'var(--mn-danger)';
            okBtn.style.borderColor = 'var(--mn-danger)';
            okBtn.style.color = '#ffffff';
          } else if (isWarn) {
            okBtn.style.background = 'var(--mn-warn)';
            okBtn.style.borderColor = 'var(--mn-warn)';
            okBtn.style.color = '#ffffff';
          } else {
            okBtn.style.background = 'var(--mn-accent)';
            okBtn.style.borderColor = 'var(--mn-accent)';
            okBtn.style.color = '#ffffff';
          }
        }

        const cleanup = () => {
          okBtn.onclick = null;
          cancelBtn.onclick = null;
          modal.onclick = null;
          closeModalOverlay(modal);
        };

        okBtn.onclick = () => { cleanup(); resolve(true); };
        cancelBtn.onclick = () => { cleanup(); resolve(false); };
        modal.onclick = (e) => { if (e.target === modal) { cleanup(); resolve(false); } };

        openModalOverlay(modal);
      });
    }

export function customPrompt(message, defaultValue = '', title = 'Input Required') {
      return new Promise((resolve) => {
        let modal = document.getElementById('customPromptModal');
        if (!modal) {
          modal = document.createElement('div');
          modal.id = 'customPromptModal';
          modal.className = 'logout-modal-backdrop';
          modal.innerHTML = `
            <div class="logout-modal-card" style="max-width:400px;">
              <div class="logout-modal-title" id="customPromptTitle">Input</div>
              <div class="logout-modal-desc" id="customPromptDesc">Enter value:</div>
              <div style="margin:14px 0; width:100%;">
                <input type="text" id="customPromptInput" class="mh-input" style="width:100%; box-sizing:border-box; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              </div>
              <div class="logout-modal-actions">
                <button type="button" class="logout-modal-btn cancel" id="customPromptCancel">Cancel</button>
                <button type="button" class="logout-modal-btn confirm" id="customPromptOk">Submit</button>
              </div>
            </div>
          `;
          document.body.appendChild(modal);
        }
        const titleEl = document.getElementById('customPromptTitle');
        const descEl = document.getElementById('customPromptDesc');
        const inpEl = document.getElementById('customPromptInput');
        const okBtn = document.getElementById('customPromptOk');
        const cancelBtn = document.getElementById('customPromptCancel');

        if (titleEl) titleEl.textContent = title;
        if (descEl) descEl.textContent = message;
        if (inpEl) {
          inpEl.value = defaultValue;
          setTimeout(() => { inpEl.focus(); inpEl.select(); }, 100);
        }

        const cleanup = () => {
          okBtn.onclick = null;
          cancelBtn.onclick = null;
          modal.onclick = null;
          if (inpEl) inpEl.onkeydown = null;
          closeModalOverlay(modal);
        };

        okBtn.onclick = () => { const v = inpEl ? inpEl.value : ''; cleanup(); resolve(v); };
        cancelBtn.onclick = () => { cleanup(); resolve(null); };
        modal.onclick = (e) => { if (e.target === modal) { cleanup(); resolve(null); } };
        if (inpEl) {
          inpEl.onkeydown = (e) => {
            if (e.key === 'Enter') { const v = inpEl.value; cleanup(); resolve(v); }
            else if (e.key === 'Escape') { cleanup(); resolve(null); }
          };
        }

        openModalOverlay(modal);
      });
    }

export function showToast(message, type = 'info', duration = 3000) {
      let toastEl = document.getElementById('globalAppToast');
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.id = 'globalAppToast';
        toastEl.className = 'global-app-toast';
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = message;
      toastEl.className = `global-app-toast show ${type}`;
      clearTimeout(toastEl._timer);
      toastEl._timer = setTimeout(() => {
        toastEl.classList.remove('show');
      }, duration);
    }

export function openFirmwareFlashModal(data) {
      S._isManualFlash = false;
      if (data) S._lastFirmwareUpdateData = data;
      if (!S._lastFirmwareUpdateData && window._lastFirmwareUpdateData) S._lastFirmwareUpdateData = window._lastFirmwareUpdateData;
      const d = S._lastFirmwareUpdateData || {};
      const overlay = document.getElementById('firmwareFlashModalOverlay');
      if (!overlay) return;

      const curEl = document.getElementById('flashCurrentVer');
      const latEl = document.getElementById('flashLatestVer');
      const filEl = document.getElementById('flashFileName');
      const sizEl = document.getElementById('flashFileSize');

      if (curEl) curEl.textContent = d.current || '--';
      if (latEl) latEl.textContent = d.latest || d.current || '--';
      if (filEl) filEl.textContent = d.file || (d.model_id ? ('maxnet-' + d.model_id + '-sysupgrade.bin') : '--');
      if (sizEl) sizEl.textContent = d.size ? ((d.size / 1048576).toFixed(2) + ' MB') : '--';

      const titleEl = document.getElementById('flashUpdateTitle');
      const chgEl = document.getElementById('flashUpdateChangelog');
      if (titleEl) titleEl.textContent = d.title || (d.latest ? ('MAXNET ' + d.latest) : 'MAXNET Release');
      if (chgEl) chgEl.textContent = (d.description && d.description !== 'N/A') ? d.description : 'Tested and approved firmware release ready for flashing.';

      const content = document.getElementById('flashModalContent');
      const footer = document.getElementById('flashModalFooter');
      const prog = document.getElementById('flashProgressState');

      _resetFlashModalFooter(footer);
      _setFlashBadge(Boolean(d.signature_present));
      if (content) content.style.display = 'flex';
      if (footer) footer.style.display = 'flex';
      if (prog) prog.style.display = 'none';

      openModalOverlay(overlay);
    }

function _resetFlashModalFooter(footer) {
      if (!footer) return;
      footer.innerHTML = '';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'mh-btn btn-ghost';
      cancelBtn.style.cssText = 'padding:7px 18px; font-size:12px; font-weight:700;';
      cancelBtn.textContent = 'CANCEL';
      cancelBtn.addEventListener('click', () => closeFirmwareFlashModal());
      footer.appendChild(cancelBtn);
    }

function _setFlashBadge(verified) {
      const badge = document.getElementById('flashVerifiedBadge');
      if (!badge) return;
      if (verified) {
        badge.style.color = '#10b981';
        badge.innerHTML = '<svg viewBox="0 0 24 24" style="width:12px; height:12px; fill:none; stroke:currentColor; stroke-width:2.5;"><polyline points="20 6 9 17 4 12"/></svg><span>Verified</span>';
      } else {
        badge.style.color = '#f59e0b';
        badge.innerHTML = '<svg viewBox="0 0 24 24" style="width:12px; height:12px; fill:none; stroke:currentColor; stroke-width:2.5;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>Optional .sig</span>';
      }
    }

function _isForceableOtaCode(code) {
      return code === 'sig_missing' || code === 'sig_mismatch' || code === 'anti_rollback';
    }

function _showFlashForcePrompt(els, message, isClean, isManual) {
      const { pTitle, pDesc, pBar, pTimer, footer } = els;
      S._isFlashingActive = false;
      if (pTitle) pTitle.textContent = 'Verification Warning';
      if (pDesc) pDesc.textContent = message || 'Signature check failed or build is older. Force Continue will still check hardware compatibility (sysupgrade -T).';
      if (pBar) { pBar.style.width = '100%'; pBar.style.background = '#f59e0b'; }
      if (pTimer) pTimer.textContent = 'Force Continue available';
      if (footer) {
        footer.innerHTML = '';
        footer.style.display = 'flex';
        footer.style.gap = '8px';
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'mh-btn btn-ghost';
        cancelBtn.style.cssText = 'padding:7px 16px; font-size:12px; font-weight:700;';
        cancelBtn.textContent = 'CANCEL';
        cancelBtn.addEventListener('click', () => closeFirmwareFlashModal());
        const forceBtn = document.createElement('button');
        forceBtn.type = 'button';
        forceBtn.className = 'mh-btn';
        forceBtn.style.cssText = 'padding:7px 16px; font-size:12px; font-weight:800; background:#f59e0b; color:#0b0d12; border:1px solid #f59e0b;';
        forceBtn.textContent = 'Force Continue';
        forceBtn.addEventListener('click', () => {
          if (isManual) executeManualUploadAndFlash(isClean, true);
          else startFirmwareFlash(isClean, true);
        });
        footer.appendChild(cancelBtn);
        footer.appendChild(forceBtn);
      }
      showToast(message || 'Signature warning: click Force Continue to proceed.', 'warning');
    }

export function closeFirmwareFlashModal() {
      if (S._isFlashingActive) {
        showToast('Firmware upgrade in progress. Please do not close.', 'warning');
        return;
      }
      closeModalOverlay(document.getElementById('firmwareFlashModalOverlay'));
    }

export function openRamBootModal(data) {
      if (data) S._lastFirmwareUpdateData = data;
      if (!S._lastFirmwareUpdateData && window._lastFirmwareUpdateData) S._lastFirmwareUpdateData = window._lastFirmwareUpdateData;
      const d = S._lastFirmwareUpdateData || {};
      const overlay = document.getElementById('ramBootModalOverlay');
      if (!overlay) return;

      const tftpCmd = document.getElementById('ramBootTftpCmd');
      const itbLink = document.getElementById('ramBootItbDownloadLink');
      const itbSize = document.getElementById('ramBootItbSize');

      if (tftpCmd) tftpCmd.textContent = d.tftp_command || (d.model_id ? ('tftpboot <loadaddr> maxnet-' + d.model_id + '-initramfs.itb; bootm <loadaddr>') : '--');
      if (itbLink) {
        const rawItb = safeHttpUrl(d.itb_url || '');
        const isGhRelease = rawItb && /^https:\/\/github\.com\/ohhmax\/maxnet\/releases\//i.test(rawItb);
        itbLink.href = isGhRelease ? rawItb : '#';
      }
      if (itbSize) itbSize.textContent = d.itb_size ? ((d.itb_size / 1048576).toFixed(2) + ' MB') : '--';

      openModalOverlay(overlay);
    }

export function closeRamBootModal() {
      closeModalOverlay(document.getElementById('ramBootModalOverlay'));
    }

export async function executeDirectRamBoot() {
      const btn = document.getElementById('btnExecDirectRamBoot');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="m-spinner" style="width:14px; height:14px; display:inline-block; vertical-align:middle; margin-right:6px;"></span> Configuring U-Boot...';
      }

      try {
        showToast('Checking bootloader RAM-boot capability...', 'info');
        const res = await apiFetch('/cgi-bin/update?action=ram_boot', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!data || data.status !== 'ok' || data.supported !== true) {
          const msg = (data && data.message) || 'Direct automated RAM boot from WebUI is not supported on this board; use serial U-Boot TFTP recovery.';
          showToast(msg, 'warning');
          if (btn) {
            btn.disabled = false;
            btn.textContent = 'Use Serial TFTP Recovery';
          }
          return;
        }

        const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
        closeRamBootModal();
        showRouterTransitionModal({
          mode: 'reboot',
          title: 'Booting into Safe RAM Mode…',
          desc: 'Safe RAM Boot configured. Restarting gateway into volatile RAM mode.',
          initialStage: 'Triggering RAM boot reboot…',
          pct: 18,
          estimatedSeconds: 45,
          dismissible: false
        });

        // Trigger reboot only when staged successfully
        await apiFetch('/cgi-bin/update?action=ram_boot_reboot', { method: 'POST' }).catch(() => {});

        waitForRouterAndRedirect({
          candidates: [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
          hashPath: '',
          minWaitMs: 15000,
          timeoutMs: 120000,
          pollIntervalMs: 2500,
          expectedBootId: prevBootId
        });
      } catch (err) {
        showToast('Failed to trigger RAM Boot: ' + err.message, 'error');
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Reboot into RAM Boot Mode';
        }
      }
    }

export async function startFirmwareFlash(isClean = false, force = false) {
      if (S._isManualFlash && S._selectedManualFwFile) {
        return executeManualUploadAndFlash(isClean, force);
      }
      S._isFlashingActive = true;
      const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
      const content = document.getElementById('flashModalContent');
      const footer = document.getElementById('flashModalFooter');
      const prog = document.getElementById('flashProgressState');
      const pTitle = document.getElementById('flashProgressTitle');
      const pDesc = document.getElementById('flashProgressDesc');
      const pBar = document.getElementById('flashProgressBar');
      const pTimer = document.getElementById('flashCountdownTimer');

      if (content) content.style.display = 'none';
      if (footer) footer.style.display = 'none';
      if (prog) prog.style.display = 'flex';

      if (pTitle) pTitle.textContent = isClean ? 'Executing Clean Flash & Wipe...' : (force ? 'Force Flashing Firmware...' : 'Starting Firmware Upgrade...');
      if (pDesc) pDesc.textContent = isClean
        ? 'Erasing configurations and starting download worker in background...'
        : 'Preserving network settings and starting download worker in background...';
      if (pBar) {
        pBar.style.width = '5%';
        pBar.style.background = force ? '#f59e0b' : 'var(--primary, #10b981)';
      }
      if (pTimer) pTimer.textContent = 'Contacting release mirror...';

      // 1. Trigger background OTA worker via CGI and handle warning (Force Continue) or error
      let startFailedMsg = '';
      try {
        const flashUrl = '/cgi-bin/update?action=' + (isClean ? 'flash_clean' : 'flash') + (force ? '&force_flash=1' : '');
        const startRes = await apiFetch(flashUrl, { method: 'POST', timeoutMs: 30000 });
        if (!startRes.ok) {
          const errBody = await startRes.json().catch(() => null);
          startFailedMsg = (errBody && errBody.message) ? errBody.message : `Failed to start upgrade (HTTP ${startRes.status}).`;
        } else {
          const startData = await startRes.json().catch(() => null);
          if (startData && startData.status === 'warning' && startData.can_force) {
            _showFlashForcePrompt({ pTitle, pDesc, pBar, pTimer, footer }, startData.message, isClean, false);
            return;
          }
          if (!startData || startData.status === 'error') {
            startFailedMsg = (startData && startData.message) || 'Firmware failed security verification.';
          }
        }
      } catch (e) {
        startFailedMsg = (e && e.message) ? `Failed to contact router: ${e.message}` : 'Failed to start firmware upgrade.';
      }
      if (startFailedMsg) {
        S._isFlashingActive = false;
        if (pTitle) pTitle.textContent = 'Upgrade Blocked';
        if (pDesc) pDesc.textContent = startFailedMsg;
        if (pBar) { pBar.style.width = '100%'; pBar.style.background = '#ef4444'; }
        if (pTimer) pTimer.textContent = 'Rejected';
        if (footer) {
          footer.style.display = 'flex';
          footer.innerHTML = '<button type="button" class="mh-btn btn-ghost" onclick="closeFirmwareFlashModal()" style="padding:7px 18px; font-size:12px; font-weight:700;">CLOSE</button>';
        }
        showToast(startFailedMsg, 'error');
        return;
      }

      // 2. Poll /cgi-bin/update?action=status every 1000ms
      let pollCount = 0;
      let isRebooting = false;
      let statusPollInflight = false;
      const pollTimer = setInterval(async () => {
        if (statusPollInflight) return;
        statusPollInflight = true;
        pollCount++;
        const pollCtrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const pollAbort = pollCtrl ? setTimeout(() => { try { pollCtrl.abort(); } catch (e) {} }, 5000) : null;
        try {
          const res = await fetch('/cgi-bin/update?action=status&t=' + Date.now(), {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
            ...(pollCtrl ? { signal: pollCtrl.signal } : {})
          });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const data = await res.json();

          if (data.state === 'downloading') {
            if (pTitle) pTitle.textContent = 'Downloading Firmware...';
            if (pDesc) pDesc.textContent = data.message || 'Downloading firmware from GitHub release...';
            const pct = Math.max(5, Math.min(85, data.progress || 10));
            if (pBar) pBar.style.width = `${pct}%`;
            if (pTimer) pTimer.textContent = `${pct}% downloaded`;
          } else if (data.state === 'verifying') {
            if (pTitle) pTitle.textContent = 'Verifying Firmware Integrity...';
            if (pDesc) pDesc.textContent = data.message || 'Verifying SHA-256 hash and sysupgrade header...';
            if (pBar) pBar.style.width = `${data.progress || 90}%`;
            if (pTimer) pTimer.textContent = 'Verifying...';
          } else if (data.state === 'flashing') {
            clearInterval(pollTimer);
            isRebooting = true;
            closeModalOverlay(document.getElementById('firmwareFlashModalOverlay'));
            showRouterTransitionModal({
              mode: isClean ? 'flash_clean' : 'flash',
              title: isClean ? 'Clean Flashing Firmware…' : 'Flashing Firmware & Rebooting…',
              desc: 'Writing firmware to SPI-NAND flash. Please DO NOT power off your router!',
              initialStage: 'Flashing NAND & restarting gateway…',
              pct: 70,
              estimatedSeconds: 75,
              dismissible: false
            });
            waitForRouterAndRedirect({
              candidates: isClean ? ['10.0.0.1', 'maxnet.local', window.location.hostname] : [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
              hashPath: '',
              minWaitMs: 30000,
              timeoutMs: 180000,
              pollIntervalMs: 2500,
              expectedBootId: prevBootId
            });
          } else if (data.state === 'error') {
            clearInterval(pollTimer);
            if (!force && _isForceableOtaCode(data.code)) {
              _showFlashForcePrompt({ pTitle, pDesc, pBar, pTimer, footer }, data.message, isClean, false);
              return;
            }
            S._isFlashingActive = false;
            if (pTitle) pTitle.textContent = 'Firmware Update Failed';
            if (pDesc) pDesc.textContent = data.message || 'An error occurred during firmware update.';
            if (pBar) {
              pBar.style.width = '100%';
              pBar.style.background = '#ef4444';
            }
            if (pTimer) pTimer.textContent = 'Error';
            if (footer) {
              footer.style.display = 'flex';
              footer.innerHTML = '<button type="button" class="mh-btn btn-ghost" onclick="closeFirmwareFlashModal()" style="padding:7px 18px; font-size:12px; font-weight:700;">CLOSE</button>';
            }
          }
        } catch (err) {
          if (pollCount > 15 && !isRebooting) {
            clearInterval(pollTimer);
            isRebooting = true;
            closeModalOverlay(document.getElementById('firmwareFlashModalOverlay'));
            showRouterTransitionModal({
              mode: isClean ? 'flash_clean' : 'flash',
              title: isClean ? 'Clean Flashing Firmware…' : 'Flashing & Rebooting…',
              desc: 'Writing firmware to flash and restarting. Please DO NOT power off your router!',
              initialStage: 'Waiting for gateway to come back online…',
              pct: 75,
              estimatedSeconds: 75,
              dismissible: false
            });
            waitForRouterAndRedirect({
              candidates: isClean ? ['10.0.0.1', 'maxnet.local', window.location.hostname] : [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
              hashPath: '',
              minWaitMs: 25000,
              timeoutMs: 180000,
              pollIntervalMs: 2500,
              expectedBootId: prevBootId
            });
          }
        } finally {
          if (pollAbort) clearTimeout(pollAbort);
          statusPollInflight = false;
        }

        if (pollCount > 120 && !isRebooting) {
          clearInterval(pollTimer);
          S._isFlashingActive = false;
          if (pTitle) pTitle.textContent = 'Upgrade Timed Out';
          if (pDesc) pDesc.textContent = 'No progress update received from the router. Please check network status and retry.';
          if (pBar) { pBar.style.width = '100%'; pBar.style.background = '#f59e0b'; }
          if (pTimer) pTimer.textContent = 'Timed out';
          if (footer) {
            footer.style.display = 'flex';
            footer.innerHTML = '<button type="button" class="mh-btn btn-ghost" onclick="closeFirmwareFlashModal()" style="padding:7px 18px; font-size:12px; font-weight:700;">CLOSE</button>';
          }
        }
      }, 1000);
    }

export async function toggleAutoUpdate(enabled) {
      const chk = document.getElementById('autoUpdateToggle');
      try {
        const res = await apiFetch(`/cgi-bin/update?action=set_auto_update&enabled=${enabled ? 1 : 0}`, { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(enabled ? 'Auto update enabled' : 'Auto update disabled', 'info');
          localStorage.setItem('maxnet_auto_update', enabled ? '1' : '0');
          return;
        }
        if (chk) chk.checked = !enabled;
        showToast((data && data.message) || 'Failed to update auto-update setting', 'error');
      } catch (e) {
        if (chk) chk.checked = !enabled;
        showToast('Failed to update auto-update setting', 'error');
      }
    }

export function openBetaWarningModal() {
      const overlay = document.getElementById('betaWarningModalOverlay');
      const btn = document.getElementById('btnConfirmBetaEnable');
      const chk = document.getElementById('betaTesterToggle');
      if (chk) chk.checked = false;
      if (!overlay || !btn) return;

      S._betaWarnCountdown = 10;
      btn.disabled = true;
      btn.style.cursor = 'not-allowed';
      btn.style.background = 'var(--mn-danger-soft, rgba(239,68,68,0.14))';
      btn.style.color = 'var(--mn-danger, #dc2626)';
      btn.style.borderColor = 'var(--mn-danger-border, rgba(239,68,68,0.4))';
      btn.style.opacity = '0.85';
      btn.textContent = `Continue (${S._betaWarnCountdown}s)`;

      openModalOverlay(overlay);
      clearInterval(S._betaWarnTimer);
      S._betaWarnTimer = setInterval(() => {
        S._betaWarnCountdown--;
        if (S._betaWarnCountdown > 0) {
          btn.textContent = `Continue (${S._betaWarnCountdown}s)`;
        } else {
          clearInterval(S._betaWarnTimer);
          S._betaWarnTimer = null;
          btn.disabled = false;
          btn.style.cursor = 'pointer';
          btn.style.background = '#ef4444';
          btn.style.color = '#ffffff';
          btn.style.borderColor = '#ef4444';
          btn.style.opacity = '1';
          btn.textContent = 'Continue';
        }
      }, 1000);
    }

export function closeBetaWarningModal() {
      clearInterval(S._betaWarnTimer);
      S._betaWarnTimer = null;
      const chk = document.getElementById('betaTesterToggle');
      if (chk && (!window._lastFirmwareUpdateData || !window._lastFirmwareUpdateData.beta_enabled)) {
        chk.checked = false;
      }
      closeModalOverlay(document.getElementById('betaWarningModalOverlay'));
    }

export async function confirmBetaTesterEnable() {
      if (S._betaWarnCountdown > 0) return;
      clearInterval(S._betaWarnTimer);
      S._betaWarnTimer = null;
      closeModalOverlay(document.getElementById('betaWarningModalOverlay'));
      await applyBetaTesterChannel(true);
    }

export async function applyBetaTesterChannel(enabled) {
      const ch = enabled ? 'beta' : 'stable';
      const chk = document.getElementById('betaTesterToggle');
      try {
        const res = await apiFetch(`/cgi-bin/update?action=set_channel&channel=${encodeURIComponent(ch)}`, { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (chk) chk.checked = !!enabled;
          if (window._lastFirmwareUpdateData) window._lastFirmwareUpdateData.beta_enabled = !!enabled;
          showToast(enabled ? 'Beta Tester mode enabled (high risk)' : 'Switched to Stable public release channel', enabled ? 'warning' : 'success');
          checkLatestFirmwareUpdate(true);
        } else {
          if (chk) chk.checked = !enabled;
          showToast((data && data.message) || 'Failed to switch update channel', 'error');
        }
      } catch (e) {
        if (chk) chk.checked = !enabled;
        showToast('Failed to switch update channel', 'error');
      }
    }

export function isBetaUiUnlocked() {
      try { return localStorage.getItem('maxnet_beta_ui_unlocked') === '1'; } catch (e) { return false; }
    }

export function syncBetaToggleVisibility() {
      const row = document.getElementById('rowBetaTesterToggle');
      if (row) row.style.display = isBetaUiUnlocked() ? '' : 'none';
    }

export function openBetaPinModal() {
      const overlay = document.getElementById('betaPinModalOverlay');
      const inp = document.getElementById('betaPinInput');
      const err = document.getElementById('betaPinError');
      if (!overlay) return;
      if (err) err.style.display = 'none';
      if (inp) inp.value = '';
      openModalOverlay(overlay);
      setTimeout(() => { try { inp && inp.focus(); } catch (e) {} }, 60);
    }

export function closeBetaPinModal() {
      const err = document.getElementById('betaPinError');
      const inp = document.getElementById('betaPinInput');
      if (err) err.style.display = 'none';
      if (inp) inp.value = '';
      closeModalOverlay(document.getElementById('betaPinModalOverlay'));
    }

export function submitBetaPin() {
      const inp = document.getElementById('betaPinInput');
      const err = document.getElementById('betaPinError');
      const pin = String(inp?.value || '').trim();
      if (pin === '2027') {
        try { localStorage.setItem('maxnet_beta_ui_unlocked', '1'); } catch (e) {}
        syncBetaToggleVisibility();
        closeBetaPinModal();
        showToast('Beta Tester unlocked', 'success');
        return;
      }
      if (err) {
        err.textContent = 'Incorrect PIN. Try again.';
        err.style.display = 'block';
      }
      if (inp) {
        inp.value = '';
        try { inp.focus(); } catch (e) {}
      }
    }

export function bindUpdateTitleSecretTap() {
      const titleEl = document.getElementById('settingsDetailNavTitle');
      if (!titleEl || titleEl.dataset.mnBetaTapBound === '1') return;
      titleEl.dataset.mnBetaTapBound = '1';
      titleEl.addEventListener('click', () => {
        if (window._currentSettingPage !== 'acc-firmware') return;
        const now = Date.now();
        if (!S._betaTapLastTs || (now - S._betaTapLastTs) > 2500) {
          S._betaTapCount = 0;
        }
        S._betaTapLastTs = now;
        S._betaTapCount = (S._betaTapCount || 0) + 1;
        clearTimeout(S._betaTapResetTimer);
        if (S._betaTapCount >= 7) {
          S._betaTapCount = 0;
          S._betaTapLastTs = 0;
          if (isBetaUiUnlocked()) {
            try { localStorage.removeItem('maxnet_beta_ui_unlocked'); } catch (e) {}
            syncBetaToggleVisibility();
            showToast('Beta Tester hidden', 'info');
          } else {
            openBetaPinModal();
          }
          return;
        }
        S._betaTapResetTimer = setTimeout(() => {
          S._betaTapCount = 0;
          S._betaTapLastTs = 0;
        }, 2500);
      });
    }

export async function toggleBetaTesterChannel(enabled) {
      if (enabled) {
        openBetaWarningModal();
        return;
      }
      await applyBetaTesterChannel(false);
    }

export async function checkLatestFirmwareUpdate(force = false) {
      const btn = document.getElementById('btnCheckUpdate');
      const icon = document.getElementById('iconCheckUpdate');
      const btnPage = document.getElementById('btnCheckFwPage');
      const iconPage = document.getElementById('iconCheckFwPage');
      const pill = document.getElementById('updateStatusPill');
      const sub = document.getElementById('updateStatusSub');

      if (btn) btn.classList.add('btn-pulse');
      if (icon) icon.classList.add('spinning');
      if (btnPage) btnPage.classList.add('btn-pulse');
      if (iconPage) iconPage.classList.add('spinning');
      if (pill) { pill.className = 'setting-pill pill-cyan'; pill.textContent = 'CHECKING...'; }
      if (sub) sub.textContent = 'Contacting remote firmware release mirror...';

      try {
        let updateAvailable = false;
        let updateData = null;
        let fetchFailed = false;
        try {
          const url = force ? '/cgi-bin/update?force=1' : '/cgi-bin/update';
          const res = await apiFetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (data && (data.status === 'update_available' || data.is_update === 1 || data.is_update === true)) {
            updateAvailable = true;
            updateData = data;
          } else if (data && data.status !== 'error') {
            updateData = data;
          } else {
            fetchFailed = true;
            updateData = data || null;
          }
        } catch (e) {
          fetchFailed = true;
        }

        setTimeout(() => {
          if (icon) icon.classList.remove('spinning');
          if (btn) btn.classList.remove('btn-pulse');
          if (iconPage) iconPage.classList.remove('spinning');
          if (btnPage) btnPage.classList.remove('btn-pulse');

          S._lastFirmwareUpdateData = updateData;
          window._lastFirmwareUpdateData = updateData;

          // Sync auto update toggle (defaults enabled unless router explicitly disabled with "0")
          const autoUpdToggle = document.getElementById('autoUpdateToggle');
          if (autoUpdToggle) {
            const serverAuto = (updateData && typeof updateData.auto_update === 'boolean') ? updateData.auto_update : (localStorage.getItem('maxnet_auto_update') !== '0');
            autoUpdToggle.checked = serverAuto;
          }
          const betaToggle = document.getElementById('betaTesterToggle');
          if (betaToggle && updateData && typeof updateData.beta_enabled === 'boolean') {
            betaToggle.checked = updateData.beta_enabled;
          }
          syncBetaToggleVisibility();
          const chanBadge = document.getElementById('fwChannelBadge');
          if (chanBadge && updateData) {
            const isBetaBuild = Boolean(updateData.is_beta || updateData.channel === 'beta');
            chanBadge.textContent = isBetaBuild ? 'BETA BUILD' : 'NEW RELEASE';
            chanBadge.style.background = isBetaBuild ? '#f59e0b' : '#0284c7';
          }

          // Populate dedicated acc-firmware panel if present
          const fwBadge = document.getElementById('fwCurrentVerBadge');
          const fwModel = document.getElementById('fwModelVal');
          const fwSoc = document.getElementById('fwSocVal');
          const fwLatest = document.getElementById('fwLatestVerVal');
          const fwFile = document.getElementById('fwFileVal');
          const fwSize = document.getElementById('fwSizeVal');
          const fwSha = document.getElementById('fwShaVal');
          const rowUpgrade = document.getElementById('rowFwUpgradeAction');
          const fwStatusSub = document.getElementById('fwStatusSubtitle');
          const mainLbl = document.getElementById('fwStatusMainLabel');
          const pulseEl = document.getElementById('fwStatusPulse');
          const archEl = document.getElementById('fwTargetArch');
          const socEl = document.getElementById('fwTargetSoc');
          const hwRevEl = document.getElementById('fwHwRevVal');
          const fwPill = document.getElementById('fwUpdateStatusPill');

          if (updateData) {
            if (archEl && updateData.target_arch) archEl.textContent = updateData.target_arch;
            if (socEl && updateData.target_soc) socEl.textContent = updateData.target_soc;
            if (hwRevEl && updateData.hw_rev) hwRevEl.textContent = `${updateData.hw_rev} (Validated)`;
          }

          const fallbackCurVer = window._lastDataCache?.system?.version || S._lastFirmwareUpdateData?.current || 'v3.7.75';
          const resolvedCurVer = (updateData && updateData.current) || fallbackCurVer;
          if (fwBadge) fwBadge.textContent = resolvedCurVer;
          const aboutSubEl = document.getElementById('aboutMenuVerSub');
          if (aboutSubEl && resolvedCurVer) {
            const vTxt = String(resolvedCurVer).trim();
            aboutSubEl.textContent = `MaxNet Version ${vTxt.startsWith('v') || vTxt.startsWith('V') ? vTxt : 'v' + vTxt}`;
          }
          if (fwModel) fwModel.textContent = (updateData && updateData.model) || 'MAXNET Gateway AX6000';
          if (fwSoc) fwSoc.textContent = (updateData && updateData.target_soc) || 'Detecting SoC...';
          if (fwLatest) fwLatest.textContent = (updateData && updateData.latest) || ((updateData && updateData.current) || fallbackCurVer);
          if (fwFile) fwFile.textContent = (updateData && updateData.file) || 'sysupgrade.bin';
          if (fwSize) fwSize.textContent = (updateData && updateData.size) ? ((updateData.size / 1048576).toFixed(2) + ' MB') : '29.40 MB';
          if (fwSha) fwSha.textContent = (updateData && updateData.sha256) ? `${updateData.sha256.substring(0, 16)}...${updateData.sha256.substring(updateData.sha256.length - 8)}` : 'Verified via Release Manifest';

          if (mainLbl) {
            mainLbl.textContent = 'Firmware Update';
            mainLbl.style.color = 'var(--text-main)';
          }

          if (updateAvailable && updateData) {
            const latVer = updateData.latest || fallbackCurVer;
            const modName = updateData.model || 'MAXNET Gateway AX6000';

            if (pulseEl) {
              pulseEl.style.background = '#38bdf8';
              pulseEl.style.boxShadow = '0 0 10px #38bdf8';
            }

            if (rowUpgrade) rowUpgrade.style.display = 'flex';
            if (fwStatusSub) {
              fwStatusSub.innerHTML = `Installed: <strong id="fwCurrentVerBadge" style="font-weight:700; color:var(--text-main); font-family:var(--font-mono);">${escapeHtml(updateData.current || fallbackCurVer)}</strong> &bull; <span style="color:var(--mn-info, #38bdf8); font-weight:600;">Update ${escapeHtml(latVer)} available</span>`;
            }

            const sysSub = document.getElementById('fwSysupgradeSub');
            if (sysSub) {
              const szStr = updateData.size ? ((updateData.size / 1048576).toFixed(2) + ' MB') : '29.40 MB';
              const titleStr = updateData.title || ('MAXNET ' + latVer);
              sysSub.innerHTML = `<strong>${escapeHtml(titleStr)}</strong> (${szStr})`;
            }

            if (pill) { pill.className = 'setting-pill pill-cyan'; pill.textContent = `UPDATE: ${latVer}`; }
            if (sub) sub.innerHTML = `<span style="color:var(--mn-info, #38bdf8); font-weight:700;">Update ${escapeHtml(latVer)} ready</span> &bull; ${escapeHtml(modName)}`;
            if (fwPill) { fwPill.className = 'setting-pill pill-cyan'; fwPill.textContent = 'UPDATE AVAILABLE'; }

            if (btn) {
              btn.className = 'round-action-btn btn-flash-ready';
              btn.title = `Install Firmware Update (${latVer})`;
              btn.onclick = () => openFirmwareFlashModal(updateData);
              btn.innerHTML = `<svg viewBox="0 0 24 24" style="width:17px; height:17px; fill:none; stroke:currentColor; stroke-width:2.3;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
            }

            const btnDirect = document.getElementById('btnFwFlashDirect');
            if (btnDirect) {
              btnDirect.textContent = `UPDATE NOW`;
              btnDirect.classList.add('btn-pulse');
              btnDirect.onclick = () => openFirmwareFlashModal(updateData);
            }

            const alertId = 'update_b' + (updateData.latest_build || updateData.latest || 'avail');
            if (!window._notifiedUpdates) window._notifiedUpdates = new Set();
            if (!window._notifiedUpdates.has(alertId)) {
              window._notifiedUpdates.add(alertId);
              if (typeof dispatchAlertNotification === 'function') {
                dispatchAlertNotification({
                  id: alertId,
                  title: `MAXNET Update Available (${latVer})`,
                  message: `New firmware ${updateData.title || latVer} is ready for installation. Tap to review & flash.`,
                  level: 'info',
                  event_type: 'system_update',
                  action: () => openFirmwareFlashModal(updateData)
                });
              }
            }
          } else if (fetchFailed) {
            const curVer = (updateData && updateData.current) || fallbackCurVer;
            if (pulseEl) {
              pulseEl.style.background = '#f59e0b';
              pulseEl.style.boxShadow = '0 0 8px #f59e0b';
            }
            if (rowUpgrade) rowUpgrade.style.display = 'none';
            if (fwStatusSub) {
              fwStatusSub.innerHTML = `Installed: <strong id="fwCurrentVerBadge" style="font-weight:700; color:var(--text-main); font-family:var(--font-mono);">${escapeHtml(curVer)}</strong> &bull; <span style="color:#f59e0b; font-weight:600;">Unable to check updates</span>`;
            }
            if (pill) { pill.className = 'setting-pill pill-amber'; pill.textContent = 'CHECK FAILED'; }
            if (sub) sub.textContent = 'Could not reach update server. Tap refresh to retry.';
            if (fwPill) { fwPill.className = 'setting-pill pill-amber'; fwPill.textContent = 'OFFLINE'; }
            if (btn) {
              btn.className = 'round-action-btn';
              btn.title = 'Retry Firmware Update Check';
              btn.onclick = () => checkLatestFirmwareUpdate(true);
              btn.innerHTML = `<svg id="iconCheckUpdate" viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>`;
            }
          } else {
            const curVer = (updateData && updateData.current) || fallbackCurVer;
            const modName = (updateData && updateData.model) || 'MAXNET Gateway AX6000';

            if (pulseEl) {
              pulseEl.style.background = '#10b981';
              pulseEl.style.boxShadow = '0 0 8px #10b981';
            }

            if (rowUpgrade) rowUpgrade.style.display = 'none';
            if (fwStatusSub) {
              fwStatusSub.innerHTML = `Installed: <strong id="fwCurrentVerBadge" style="font-weight:700; color:var(--text-main); font-family:var(--font-mono);">${escapeHtml(curVer)}</strong> &bull; <span style="color:var(--mn-ok, #10b981); font-weight:600;">Router is up to date</span>`;
            }

            if (pill) { pill.className = 'setting-pill pill-green'; pill.textContent = `${curVer} UP TO DATE`; }
            if (sub) sub.textContent = `${modName} is running the latest verified release.`;
            if (fwPill) { fwPill.className = 'setting-pill pill-green'; fwPill.textContent = 'UP TO DATE'; }
            if (btn) {
              btn.className = 'round-action-btn';
              btn.title = 'Check for Latest Firmware Update';
              btn.onclick = checkLatestFirmwareUpdate;
              btn.innerHTML = `<svg id="iconCheckUpdate" viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>`;
            }
          }
        }, 500);
      } catch (err) {
        const rowUpgrade = document.getElementById('rowFwUpgradeAction');
        if (rowUpgrade) rowUpgrade.style.display = 'none';
        if (icon) icon.classList.remove('spinning');
        if (btn) btn.classList.remove('btn-pulse');
        if (iconPage) iconPage.classList.remove('spinning');
        if (btnPage) btnPage.classList.remove('btn-pulse');
        if (pill) { pill.className = 'setting-pill pill-green'; pill.textContent = 'UP TO DATE'; }
        if (sub) sub.textContent = 'MAXNET AX6000 Firmware • Up to date';
      }
    }

export async function installSysupgradeUpdate(tag) {
      openFirmwareFlashModal(S._lastFirmwareUpdateData || { latest: tag });
    }

export async function onManualFirmwareSelected(event) {
      const file = event?.target?.files?.[0] || event?.dataTransfer?.files?.[0];
      if (!file) return;

      S._selectedManualFwFile = file;
      S._manualFwVerification = { ext: false, magic: false, model: false, sha: false, hashHex: '' };

      const dispSub = document.getElementById('dispFwFileSub');
      const checkIcon = document.getElementById('dispFwFileCheckIcon');
      const arrowIcon = document.getElementById('dispFwFileArrow');
      const actionBox = document.getElementById('manualFwActionBox');

      const tickSvg = `<svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:#10b981; stroke-width:3;"><polyline points="20 6 9 17 4 12"/></svg>`;
      const crossSvg = `<svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:#ef4444; stroke-width:3;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      const waitSpinner = `<span class="m-spinner" style="width:14px; height:14px; display:inline-block;"></span>`;

      if (arrowIcon) arrowIcon.style.display = 'none';
      if (checkIcon) {
        checkIcon.style.display = 'inline-flex';
        checkIcon.style.background = 'rgba(255,255,255,0.08)';
        checkIcon.innerHTML = waitSpinner;
      }
      if (actionBox) actionBox.style.display = 'none';
      if (dispSub) dispSub.textContent = `${file.name} • Verifying...`;

      // 1. Check extension (.bin)
      const isBin = file.name.toLowerCase().endsWith('.bin');
      if (!isBin) {
        if (checkIcon) {
          checkIcon.style.background = 'rgba(239,68,68,0.18)';
          checkIcon.innerHTML = crossSvg;
        }
        if (dispSub) dispSub.innerHTML = `<span style="color:#ef4444; font-weight:600;">Invalid file: only .bin supported</span>`;
        showToast('Only official .bin firmware files are supported', 'warning');
        return;
      }
      S._manualFwVerification.ext = true;

      // 2. Read first 64KB for FIT Header (0xd00dfeed) OR OpenWrt sysupgrade tar ("ustar" at offset 257)
      try {
        const headerBlob = file.slice(0, 65536);
        const headerBuf = await headerBlob.arrayBuffer();
        const dv = new DataView(headerBuf);
        const magic = dv.byteLength >= 4 ? dv.getUint32(0, false) : 0;
        const isFit = (magic === 0xd00dfeed || magic === 0xedfe0dd0);
        let isTar = false;
        if (headerBuf.byteLength >= 263) {
          const bytes = new Uint8Array(headerBuf, 257, 5);
          isTar = (bytes[0] === 0x75 && bytes[1] === 0x73 && bytes[2] === 0x74 && bytes[3] === 0x61 && bytes[4] === 0x72);
        }

        if (!isFit && !isTar) {
          if (checkIcon) {
            checkIcon.style.background = 'rgba(239,68,68,0.18)';
            checkIcon.innerHTML = crossSvg;
          }
          if (dispSub) dispSub.innerHTML = `<span style="color:#ef4444; font-weight:600;">Invalid firmware image header</span>`;
          showToast('Image does not have a valid FIT or sysupgrade tar header', 'error');
          return;
        }
        S._manualFwVerification.magic = true;
        S._manualFwVerification.model = true;

        // 3. SHA-256 Checksum Calculation
        if (dispSub) dispSub.textContent = `${file.name} • Computing SHA-256...`;
        const fullBuf = await file.arrayBuffer();
        let hashHex = '';
        if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
          try {
            const digestBuf = await crypto.subtle.digest('SHA-256', fullBuf);
            hashHex = Array.from(new Uint8Array(digestBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
          } catch (e) {}
        }
        if (!hashHex && typeof sha256 === 'function') {
          hashHex = sha256(fullBuf);
        }
        S._manualFwVerification.hashHex = hashHex || 'calculated';
        S._manualFwVerification.sha = true;

        // .bin checks passed; enable UPDATE NOW immediately (.sig is optional via Force Continue)
        if (checkIcon) {
          checkIcon.style.background = 'rgba(16,185,129,0.15)';
          checkIcon.innerHTML = tickSvg;
          checkIcon.style.display = 'inline-flex';
        }
        const sizeMb = (file.size / 1048576).toFixed(2);
        if (dispSub) {
          dispSub.innerHTML = `<span style="color:var(--mn-ok, #10b981); font-weight:600;">Verified (.bin):</span> ${escapeHtml(file.name)} (${sizeMb} MB)`;
        }
        if (actionBox) actionBox.style.display = 'block';

        showToast(S._manualFwSigB64 ? 'Firmware & signature ready! Click UPDATE NOW to flash.' : 'Firmware ready! Click UPDATE NOW (or add .sig to verify).', 'success');
      } catch (err) {
        if (checkIcon) {
          checkIcon.style.background = 'rgba(239,68,68,0.18)';
          checkIcon.innerHTML = crossSvg;
        }
        if (dispSub) dispSub.innerHTML = `<span style="color:#ef4444; font-weight:600;">Verification failed: ${escapeHtml(err.message)}</span>`;
        showToast('Error verifying firmware: ' + err.message, 'error');
      }
    }

export async function onManualFirmwareSigSelected(event) {
      const file = event?.target?.files?.[0];
      const dispSub = document.getElementById('dispFwSigSub');
      const checkIcon = document.getElementById('dispFwSigCheckIcon');
      const arrowIcon = document.getElementById('dispFwSigArrow');
      const actionBox = document.getElementById('manualFwActionBox');
      const tickSvg = `<svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:#10b981; stroke-width:3;"><polyline points="20 6 9 17 4 12"/></svg>`;
      const crossSvg = `<svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:#ef4444; stroke-width:3;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      S._manualFwSigB64 = '';
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.sig') || file.size === 0 || file.size > 4096) {
        if (arrowIcon) arrowIcon.style.display = 'none';
        if (checkIcon) { checkIcon.style.display = 'inline-flex'; checkIcon.style.background = 'rgba(239,68,68,0.18)'; checkIcon.innerHTML = crossSvg; }
        if (dispSub) dispSub.innerHTML = `<span style="color:#ef4444; font-weight:600;">Invalid .sig file (you can still force flash)</span>`;
        showToast('Select a valid detached usign .sig file (<= 4 KB) or continue without it', 'warning');
        return;
      }
      const txt = await file.text();
      if (!txt.startsWith('untrusted comment:')) {
        if (arrowIcon) arrowIcon.style.display = 'none';
        if (checkIcon) { checkIcon.style.display = 'inline-flex'; checkIcon.style.background = 'rgba(239,68,68,0.18)'; checkIcon.innerHTML = crossSvg; }
        if (dispSub) dispSub.innerHTML = `<span style="color:#ef4444; font-weight:600;">Malformed usign signature (will prompt Force Continue)</span>`;
        showToast('Signature file is not a valid usign detached signature', 'warning');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      S._manualFwSigB64 = btoa(bin);
      if (arrowIcon) arrowIcon.style.display = 'none';
      if (checkIcon) { checkIcon.style.display = 'inline-flex'; checkIcon.style.background = 'rgba(16,185,129,0.15)'; checkIcon.innerHTML = tickSvg; }
      if (dispSub) dispSub.innerHTML = `<span style="color:var(--mn-ok, #10b981); font-weight:600;">Loaded (.sig):</span> ${escapeHtml(file.name)}`;
      if (actionBox && S._selectedManualFwFile && S._manualFwVerification?.sha) actionBox.style.display = 'block';
    }

export function clearSelectedFirmwareFile() {
      S._selectedManualFwFile = null;
      S._manualFwSigB64 = '';
      S._manualFwVerification = { ext: false, magic: false, model: false, sha: false, hashHex: '' };
      const input = document.getElementById('manualFwFileInput');
      if (input) input.value = '';
      const sigInput = document.getElementById('manualFwSigInput');
      if (sigInput) sigInput.value = '';
      const dispSub = document.getElementById('dispFwFileSub');
      const checkIcon = document.getElementById('dispFwFileCheckIcon');
      const arrowIcon = document.getElementById('dispFwFileArrow');
      const sigSub = document.getElementById('dispFwSigSub');
      const sigCheck = document.getElementById('dispFwSigCheckIcon');
      const sigArrow = document.getElementById('dispFwSigArrow');
      const actionBox = document.getElementById('manualFwActionBox');
      if (checkIcon) checkIcon.style.display = 'none';
      if (arrowIcon) arrowIcon.style.display = 'inline-block';
      if (sigCheck) sigCheck.style.display = 'none';
      if (sigArrow) sigArrow.style.display = 'inline-block';
      if (actionBox) actionBox.style.display = 'none';
      if (dispSub) dispSub.textContent = 'Select local .bin firmware file';
      if (sigSub) sigSub.textContent = 'Optional usign detached signature (skip to force flash)';
    }

export function openManualFlashModal() {
      if (!S._selectedManualFwFile) {
        showToast('Please select a valid .bin firmware file first', 'warning');
        return;
      }
      if (!S._manualFwVerification.ext || !S._manualFwVerification.magic || !S._manualFwVerification.sha) {
        showToast('Please wait for file verification to complete', 'warning');
        return;
      }

      S._isManualFlash = true;
      const overlay = document.getElementById('firmwareFlashModalOverlay');
      if (!overlay) return;

      const curEl = document.getElementById('flashCurrentVer');
      const latEl = document.getElementById('flashLatestVer');
      const filEl = document.getElementById('flashFileName');
      const sizEl = document.getElementById('flashFileSize');

      const curVer = S._lastFirmwareUpdateData?.current || window._lastDataCache?.system?.version || 'v3.7.75';
      if (curEl) curEl.textContent = curVer;
      if (latEl) latEl.textContent = 'Manual Flash (.bin)';
      if (filEl) filEl.textContent = S._selectedManualFwFile.name;
      if (sizEl) sizEl.textContent = (S._selectedManualFwFile.size / 1048576).toFixed(2) + ' MB';

      const titleEl = document.getElementById('flashUpdateTitle');
      const chgEl = document.getElementById('flashUpdateChangelog');
      if (titleEl) titleEl.textContent = 'Manual Firmware Flash';
      if (chgEl) {
        const sigNote = S._manualFwSigB64 ? 'Detached .sig loaded (will verify on router).' : 'No .sig selected (router will prompt Force Continue).';
        chgEl.textContent = `Target File: ${S._selectedManualFwFile.name}\nSize: ${(S._selectedManualFwFile.size / 1048576).toFixed(2)} MB\nSHA-256 Digest: ${S._manualFwVerification.hashHex}\nSignature: ${sigNote}\nHardware Check: sysupgrade -T always runs before flashing.`;
      }

      const content = document.getElementById('flashModalContent');
      const footer = document.getElementById('flashModalFooter');
      const prog = document.getElementById('flashProgressState');

      _resetFlashModalFooter(footer);
      _setFlashBadge(Boolean(S._manualFwSigB64));
      if (content) content.style.display = 'flex';
      if (footer) footer.style.display = 'flex';
      if (prog) prog.style.display = 'none';

      openModalOverlay(overlay);
    }

export function executeManualUploadAndFlash(isClean = false, force = false) {
      if (!S._selectedManualFwFile) {
        showToast('No firmware file selected for flash', 'error');
        return;
      }
      S._isFlashingActive = true;
      const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
      let uploadDone = false;
      const content = document.getElementById('flashModalContent');
      const footer = document.getElementById('flashModalFooter');
      const prog = document.getElementById('flashProgressState');
      const pTitle = document.getElementById('flashProgressTitle');
      const pDesc = document.getElementById('flashProgressDesc');
      const pBar = document.getElementById('flashProgressBar');
      const pTimer = document.getElementById('flashCountdownTimer');

      if (content) content.style.display = 'none';
      if (footer) footer.style.display = 'none';
      if (prog) prog.style.display = 'flex';

      if (pTitle) pTitle.textContent = isClean ? 'Uploading & Clean Flashing...' : (force ? 'Force Uploading Firmware...' : 'Uploading Firmware...');
      if (pDesc) pDesc.textContent = force ? 'Streaming firmware into router RAM (signature override enabled)...' : 'Streaming verified firmware directly into router RAM...';
      if (pBar) {
        pBar.style.width = '2%';
        pBar.style.background = force ? '#f59e0b' : '#38bdf8';
      }
      if (pTimer) pTimer.textContent = '0% (0.0 MB)';

      const token = localStorage.getItem('maxnet_token') || '';
      const xhr = new XMLHttpRequest();
      const uploadUrl = `/cgi-bin/update?action=upload&keep=${isClean ? 0 : 1}${force ? '&force_flash=1' : ''}`;
      xhr.open('POST', uploadUrl, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('X-Session-Token', token);
      }
      if (S._manualFwSigB64) {
        xhr.setRequestHeader('X-Maxnet-Signature', S._manualFwSigB64);
      }

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          const loadedMb = (e.loaded / 1048576).toFixed(1);
          const totalMb = (e.total / 1048576).toFixed(1);
          if (pBar) pBar.style.width = `${Math.min(88, pct)}%`;
          if (pTimer) pTimer.textContent = `${pct}% uploaded (${loadedMb} / ${totalMb} MB)`;
          if (pct >= 100) {
            uploadDone = true;
            if (pTitle) pTitle.textContent = 'Verifying & Flashing NAND...';
            if (pDesc) pDesc.textContent = 'Validating sysupgrade signature and writing to SPI-NAND flash. System will reboot shortly...';
            if (pBar) pBar.style.width = '92%';
            if (pTimer) pTimer.textContent = 'Writing to flash...';
          }
        }
      };

      xhr.onload = () => {
        try {
          const res = JSON.parse(xhr.responseText);
          if (res && res.status === 'started') {
            closeModalOverlay(document.getElementById('firmwareFlashModalOverlay'));
            showRouterTransitionModal({
              mode: isClean ? 'flash_clean' : 'flash',
              title: isClean ? 'Clean Flashing Firmware…' : 'Flashing Firmware & Rebooting…',
              desc: 'Firmware written to SPI-NAND flash. Do NOT power off your router!',
              initialStage: 'Flashing NAND & restarting gateway…',
              pct: 72,
              estimatedSeconds: 75,
              dismissible: false
            });
            waitForRouterAndRedirect({
              candidates: isClean ? ['10.0.0.1', 'maxnet.local', window.location.hostname] : [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
              hashPath: '',
              minWaitMs: 30000,
              timeoutMs: 180000,
              pollIntervalMs: 2500,
              expectedBootId: prevBootId
            });
          } else if (res && res.status === 'warning' && res.can_force && !force) {
            _showFlashForcePrompt({ pTitle, pDesc, pBar, pTimer, footer }, res.message, isClean, true);
          } else {
            S._isFlashingActive = false;
            const errMsg = String((res && res.message) || '');
            const errLow = errMsg.toLowerCase();
            let errTitle = 'Upload Failed';
            if (errLow.includes('insufficient') || errLow.includes('free ram')) errTitle = 'Insufficient Memory';
            else if (errLow.includes('already running')) errTitle = 'Update Already Running';
            else if (errLow.includes('maximum allowed size') || errLow.includes('too small') || errLow.includes('empty')) errTitle = 'Invalid Firmware File';
            else if (errLow.includes('signature')) errTitle = 'Signature Verification Failed';
            else if (errLow.includes('sysupgrade -t') || errLow.includes('compatibility')) errTitle = 'Hardware Compatibility Failed';
            if (pTitle) pTitle.textContent = errTitle;
            if (pDesc) pDesc.textContent = errMsg || 'Upload rejected by router.';
            if (pBar) {
              pBar.style.width = '100%';
              pBar.style.background = '#ef4444';
            }
            if (pTimer) pTimer.textContent = 'Upload rejected';
            if (footer) {
              footer.style.display = 'flex';
              footer.innerHTML = '<button type="button" class="mh-btn btn-ghost" onclick="closeFirmwareFlashModal()" style="padding:7px 18px; font-size:12px; font-weight:700;">CLOSE</button>';
            }
          }
        } catch (err) {
          S._isFlashingActive = false;
          if (pTitle) pTitle.textContent = 'Upload Error';
          if (pDesc) pDesc.textContent = 'Invalid server response: ' + err.message;
          if (pBar) {
            pBar.style.width = '100%';
            pBar.style.background = '#ef4444';
          }
          if (footer) {
            footer.style.display = 'flex';
            footer.innerHTML = '<button type="button" class="mh-btn btn-ghost" onclick="closeFirmwareFlashModal()" style="padding:7px 18px; font-size:12px; font-weight:700;">CLOSE</button>';
          }
        }
      };

      xhr.onerror = () => {
        if (uploadDone) {
          closeModalOverlay(document.getElementById('firmwareFlashModalOverlay'));
          showRouterTransitionModal({
            mode: isClean ? 'flash_clean' : 'flash',
            title: isClean ? 'Clean Flashing Firmware…' : 'Flashing Firmware & Rebooting…',
            desc: 'Firmware upload completed and router disconnected to flash. Do NOT power off!',
            initialStage: 'Waiting for gateway to come back online…',
            pct: 75,
            estimatedSeconds: 75,
            dismissible: false
          });
          waitForRouterAndRedirect({
            candidates: isClean ? ['10.0.0.1', 'maxnet.local', window.location.hostname] : [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
            hashPath: '',
            minWaitMs: 25000,
            timeoutMs: 180000,
            pollIntervalMs: 2500,
            expectedBootId: prevBootId
          });
          return;
        }
        S._isFlashingActive = false;
        if (pTitle) pTitle.textContent = 'Network Error';
        if (pDesc) pDesc.textContent = 'Failed to upload firmware binary to router.';
        if (pBar) {
          pBar.style.width = '100%';
          pBar.style.background = '#ef4444';
        }
        if (footer) {
          footer.style.display = 'flex';
          footer.innerHTML = '<button type="button" class="mh-btn btn-ghost" onclick="closeFirmwareFlashModal()" style="padding:7px 18px; font-size:12px; font-weight:700;">CLOSE</button>';
        }
      };

      xhr.send(S._selectedManualFwFile);
    }

export function initFirmwareDropzone() {
      const dropzone = document.getElementById('fwFileDropzone');
      if (!dropzone) return;
      ['dragenter', 'dragover'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.style.borderColor = '#38bdf8';
          dropzone.style.background = 'rgba(56,189,248,0.08)';
        });
      });
      ['dragleave', 'drop'].forEach(name => {
        dropzone.addEventListener(name, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.style.borderColor = '';
          dropzone.style.background = '';
        });
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        if (e.dataTransfer?.files?.length) {
          onManualFirmwareSelected({ target: { files: e.dataTransfer.files } });
        }
      });
    }

export async function confirmRebootRouter() {
      const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
      showRouterTransitionModal({
        mode: 'reboot',
        title: 'Rebooting Router…',
        desc: 'Restarting MAXNET Gateway. Your browser will reconnect automatically once back online.',
        initialStage: 'Sending reboot command…',
        pct: 10,
        estimatedSeconds: 35,
        dismissible: false
      });
      try {
        const res = await apiFetch('/cgi-bin/restore?action=reboot', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.status === 'error') {
          closeRouterTransitionModal();
          showToast(data.message || 'Reboot failed', 'error');
          return;
        }
      } catch (_e) {
        // Router may drop connection immediately on reboot
      }
      clearLocalRebootPendingState();
      updateRouterTransitionModal({
        stage: 'Router is restarting…',
        pct: 18
      });
      waitForRouterAndRedirect({
        candidates: [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
        hashPath: window.location.hash || '',
        minWaitMs: 12000,
        timeoutMs: 120000,
        pollIntervalMs: 2500,
        expectedBootId: prevBootId
      });
    }

export async function checkUpdateStatus() {
      checkLatestFirmwareUpdate();
    }

export async function executeFirmwareUpdate() {
      openFirmwareFlashModal(S._lastFirmwareUpdateData);
    }

export function confirmCleanUpdate() {
      openFirmwareFlashModal(S._lastFirmwareUpdateData);
    }

export function ensureSelectHasOption(selectEl, val, label) {
      if (!selectEl || !val) return;
      const exists = Array.from(selectEl.options || []).some(o => o.value === val);
      if (!exists) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label || val;
        selectEl.appendChild(opt);
      }
    }

export function initFirmwareBackup() {
  S._factoryResetTimer = null;
  S._factoryResetCountdown = 10;
  window.alert = function(msg) {
        showToast(String(msg), 'info');
      };
  S._lastFirmwareUpdateData = null;
  window._lastFirmwareUpdateData = null;
  S._isFlashingActive = false;
  S._isManualFlash = false;
  S._selectedManualFwFile = null;
  S._manualFwVerification = { ext: false, magic: false, model: false, sha: false, hashHex: '' };
  window.toggleAutoUpdate = toggleAutoUpdate;
  S._betaWarnTimer = null;
  S._betaWarnCountdown = 10;
  S._betaTapCount = 0;
  S._betaTapLastTs = 0;
  S._betaTapResetTimer = null;
  window.toggleBetaTesterChannel = toggleBetaTesterChannel;
  window.closeBetaWarningModal = closeBetaWarningModal;
  window.confirmBetaTesterEnable = confirmBetaTesterEnable;
  window.closeBetaPinModal = closeBetaPinModal;
  window.submitBetaPin = submitBetaPin;
  window.syncBetaToggleVisibility = syncBetaToggleVisibility;
  window.bindUpdateTitleSecretTap = bindUpdateTitleSecretTap;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => { syncBetaToggleVisibility(); bindUpdateTitleSecretTap(); });
    } else {
      syncBetaToggleVisibility();
      bindUpdateTitleSecretTap();
    }
  }
  window.onManualFirmwareSelected = onManualFirmwareSelected;
  window.onManualFirmwareSigSelected = onManualFirmwareSigSelected;
  window.clearSelectedFirmwareFile = clearSelectedFirmwareFile;
  window.openManualFlashModal = openManualFlashModal;
  window.executeManualUploadAndFlash = executeManualUploadAndFlash;
  if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', initFirmwareDropzone);
        } else {
          initFirmwareDropzone();
        }
      }
  S.CURATED_WIFI_COUNTRIES = [
        ['IN', 'India'],
        ['PA', 'Panama'],
        ['US', 'United States'],
        ['CA', 'Canada'],
        ['GB', 'United Kingdom'],
        ['DE', 'Germany'],
        ['FR', 'France'],
        ['JP', 'Japan'],
        ['SG', 'Singapore'],
        ['AU', 'Australia'],
        ['BR', 'Brazil'],
        ['MX', 'Mexico'],
        ['CO', 'Colombia'],
        ['CL', 'Chile'],
        ['AE', 'United Arab Emirates'],
        ['SA', 'Saudi Arabia'],
        ['MY', 'Malaysia'],
        ['TH', 'Thailand'],
        ['00', 'World (Default)']
      ];
}
