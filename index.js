(function () {
    'use strict';

    const SCRIPT_NAME = '江湖更新提醒';
    const VERSION = '1.0.0';

    const CONFIG = {
        owner: 'goodgod7006',
        repo: 'jianghuupdate',
        branch: 'main',
        manifest: 'update.json',

        firstCheckDelay: 3000,
        checkInterval: 7 * 24 * 60 * 60 * 1000,
        retryInterval: 60 * 60 * 1000,
        requestTimeout: 8000,
    };

    const STORAGE_KEY = 'jianghu_update_notice_v1';
    const NOTICE_ID = 'jianghu-update-notice';
    const PANEL_ID = 'jianghu-update-settings';

    const RAW_URL =
        `https://raw.githubusercontent.com/${CONFIG.owner}/${CONFIG.repo}/${CONFIG.branch}/${CONFIG.manifest}`;

    const API_URL =
        `https://api.github.com/repos/${CONFIG.owner}/${CONFIG.repo}/contents/${CONFIG.manifest}?ref=${CONFIG.branch}`;

    const CDN_URL =
        `https://cdn.jsdelivr.net/gh/${CONFIG.owner}/${CONFIG.repo}@${CONFIG.branch}/${CONFIG.manifest}`;

    let currentManifest = null;
    let observer = null;
    let checkPromise = null;

    function readStore() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
        } catch (_) {
            return {};
        }
    }

    function writeStore(patch) {
        try {
            const store = { ...readStore(), ...patch };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
        } catch (_) {}
    }

    function compareVersions(a, b) {
        const pa = String(a).split('.').map(Number);
        const pb = String(b).split('.').map(Number);

        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const x = pa[i] || 0;
            const y = pb[i] || 0;

            if (x > y) return 1;
            if (x < y) return -1;
        }

        return 0;
    }

    function decodeBase64(text) {
        const binary = atob(text.replace(/\s/g, ''));
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        return new TextDecoder('utf-8').decode(bytes);
    }

    async function request(url, isApi = false) {
        const controller = new AbortController();
        const timer = setTimeout(
            () => controller.abort(),
            CONFIG.requestTimeout
        );

        try {
            const response = await fetch(url, {
                cache: 'no-store',
                signal: controller.signal,
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            if (isApi) {
                const data = await response.json();
                return JSON.parse(decodeBase64(data.content));
            }

            return await response.json();
        } finally {
            clearTimeout(timer);
        }
    }

    async function fetchManifest() {
        const sources = [
            () => request(`${RAW_URL}?t=${Date.now()}`),
            () => request(`${API_URL}&t=${Date.now()}`, true),
            () => request(`${CDN_URL}?t=${Date.now()}`),
        ];

        for (const get of sources) {
            try {
                const data = await get();

                if (
                    !data ||
                    typeof data.latest !== 'string' ||
                    !/^\d+(\.\d+){1,3}$/.test(data.latest)
                ) {
                    continue;
                }

                return data;
            } catch (_) {}
        }

        throw new Error('所有更新源均不可用');
    }

    async function checkUpdate(manual = false) {
        if (checkPromise) return checkPromise;

        checkPromise = (async () => {
            try {
                const store = readStore();

                if (!manual && store.disabled === true) {
                    return;
                }

                const now = Date.now();

                if (
                    !manual &&
                    store.lastChecked &&
                    now - store.lastChecked < CONFIG.checkInterval
                ) {
                    return;
                }

                const manifest = await fetchManifest();

                currentManifest = manifest;

                writeStore({
                    lastChecked: now,
                    latest: manifest.latest,
                });

                renderNotice();

                if (manual && compareVersions(manifest.latest, VERSION) <= 0) {
                    alert('当前已经是最新版本。');
                }

                return manifest;
            } catch (_) {
                // 网络失败保持静默，不记录成功检查时间
                return null;
            } finally {
                checkPromise = null;
            }
        })();

        return checkPromise;
    }

    function escapeHTML(value) {
        return String(value ?? '').replace(/[&<>"']/g, char => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        })[char]);
    }

    function renderNotice() {
        const manifest = currentManifest;
        if (!manifest) return;

        if (compareVersions(manifest.latest, VERSION) <= 0) {
            removeNotice();
            return;
        }

        const store = readStore();

        if (store.ignoredVersion === manifest.latest) {
            removeNotice();
            return;
        }

        const chat = document.querySelector('#chat');
        if (!chat) return;

        const firstMessage = chat.querySelector('.mes');
        if (!firstMessage) return;

        let notice = document.getElementById(NOTICE_ID);

        if (!notice) {
            notice = document.createElement('div');
            notice.id = NOTICE_ID;
        }

        const notes = escapeHTML(manifest.notes || '本轮暂无更新说明')
            .replace(/\n/g, '<br>');

        notice.innerHTML = `
            <div class="jianghu-update-title">
                ${escapeHTML(manifest.notice || SCRIPT_NAME)}
                <span>v${escapeHTML(manifest.latest)}</span>
            </div>
            <div class="jianghu-update-notes">${notes}</div>
            <div class="jianghu-update-footer">
                <span>请去原帖更新</span>
                <button data-action="ignore">忽略本版本</button>
            </div>
        `;

        notice.querySelector('[data-action="ignore"]').onclick = () => {
            writeStore({ ignoredVersion: manifest.latest });
            removeNotice();
        };

        firstMessage.parentNode.insertBefore(notice, firstMessage);
    }

    function removeNotice() {
        document.getElementById(NOTICE_ID)?.remove();
    }

    function installStyle() {
        if (document.getElementById('jianghu-update-style')) return;

        const style = document.createElement('style');
        style.id = 'jianghu-update-style';

        style.textContent = `
            #${NOTICE_ID} {
                box-sizing: border-box;
                margin: 12px auto;
                padding: 14px 16px;
                width: min(94%, 760px);
                border: 1px solid rgba(150,150,150,.35);
                border-radius: 10px;
                background: rgba(120,120,120,.09);
                color: var(--SmartThemeBodyColor, inherit);
                font-size: 13px;
                line-height: 1.7;
            }

            #${NOTICE_ID} .jianghu-update-title {
                font-weight: bold;
                font-size: 15px;
                margin-bottom: 8px;
            }

            #${NOTICE_ID} .jianghu-update-title span {
                margin-left: 8px;
                opacity: .65;
                font-size: 12px;
            }

            #${NOTICE_ID} .jianghu-update-footer {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-top: 12px;
                font-size: 12px;
                opacity: .8;
            }

            #${NOTICE_ID} button,
            #${PANEL_ID} button {
                cursor: pointer;
                border: 1px solid rgba(150,150,150,.4);
                border-radius: 6px;
                padding: 4px 9px;
                background: transparent;
                color: inherit;
            }

            #${PANEL_ID} {
                position: fixed;
                z-index: 99999;
                right: 18px;
                bottom: 65px;
                width: 230px;
                padding: 14px;
                border: 1px solid rgba(150,150,150,.4);
                border-radius: 10px;
                background: var(--SmartThemeBlurTintColor, #333);
                color: var(--SmartThemeBodyColor, white);
                box-shadow: 0 4px 18px rgba(0,0,0,.2);
                font-size: 13px;
            }

            #${PANEL_ID} button {
                display: block;
                width: 100%;
                margin-top: 9px;
            }

            #jianghu-update-toggle {
                position: fixed;
                z-index: 99998;
                right: 18px;
                bottom: 18px;
                border: 1px solid rgba(150,150,150,.4);
                border-radius: 20px;
                padding: 7px 12px;
                background: var(--SmartThemeBlurTintColor, #333);
                color: var(--SmartThemeBodyColor, white);
                cursor: pointer;
                font-size: 12px;
            }
        `;

        document.head.appendChild(style);
    }

    function createSettings() {
        if (document.getElementById('jianghu-update-toggle')) return;

        const toggle = document.createElement('button');
        toggle.id = 'jianghu-update-toggle';
        toggle.textContent = '更新设置';

        toggle.onclick = () => {
            const old = document.getElementById(PANEL_ID);
            if (old) {
                old.remove();
                return;
            }

            const panel = document.createElement('div');
            panel.id = PANEL_ID;

            const store = readStore();

            panel.innerHTML = `
                <strong>江湖更新提醒</strong>
                <button data-action="check">立即检查</button>
                <button data-action="toggle">
                    ${store.disabled ? '重新开启自动提醒' : '关闭自动提醒'}
                </button>
                <button data-action="reset">重置忽略记录</button>
            `;

            panel.querySelector('[data-action="check"]').onclick = async () => {
                const result = await checkUpdate(true);
                if (!result) alert('检查失败，请稍后重试。');
            };

            panel.querySelector('[data-action="toggle"]').onclick = () => {
                writeStore({ disabled: !store.disabled });
                panel.remove();

                if (store.disabled) {
                    checkUpdate(false);
                } else {
                    removeNotice();
                }
            };

            panel.querySelector('[data-action="reset"]').onclick = () => {
                writeStore({ ignoredVersion: '' });
                panel.remove();
                renderNotice();
            };

            document.body.appendChild(panel);
        };

        document.body.appendChild(toggle);
    }

    function observeChat() {
        const chat = document.querySelector('#chat');
        if (!chat || observer) return;

        observer = new MutationObserver(() => {
            if (currentManifest) renderNotice();
        });

        observer.observe(chat, {
            childList: true,
            subtree: true,
        });
    }

    function scheduleNextCheck() {
        const store = readStore();

        if (store.disabled) return;

        const elapsed = Date.now() - Number(store.lastChecked || 0);
        const delay = store.lastChecked
            ? Math.max(1000, CONFIG.checkInterval - elapsed)
            : CONFIG.firstCheckDelay;

        setTimeout(async () => {
            await checkUpdate(false);

            if (!readStore().lastChecked ||
                Date.now() - readStore().lastChecked >= CONFIG.checkInterval) {
                setTimeout(scheduleNextCheck, CONFIG.retryInterval);
            } else {
                scheduleNextCheck();
            }
        }, delay);
    }

    function init() {
        installStyle();
        createSettings();
        observeChat();

        const store = readStore();

        if (!store.disabled) {
            scheduleNextCheck();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }

})();
