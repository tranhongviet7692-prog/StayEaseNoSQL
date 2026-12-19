// Hệ thống thông báo Toast & Modal xác nhận cao cấp cho VietChill (thay thế hoàn toàn alert/confirm mặc định)
const VietChillUI = (() => {
    const CONFIG = {
        success: { title: 'Thành công', icon: 'bi-check-circle-fill', accent: '#15803d', badgeBg: '#dcfce7', badgeColor: '#14532d' },
        warning: { title: 'Lưu ý', icon: 'bi-exclamation-triangle-fill', accent: '#b45309', badgeBg: '#fef3c7', badgeColor: '#92400e' },
        danger:  { title: 'Không thể thực hiện', icon: 'bi-x-circle-fill', accent: '#b91c1c', badgeBg: '#fee2e2', badgeColor: '#991b1b' },
        info:    { title: 'Thông báo', icon: 'bi-info-circle-fill', accent: '#14532d', badgeBg: '#dcfce7', badgeColor: '#14532d' }
    };

    function getToastContainer() {
        let el = document.getElementById('seToastContainer');
        if (!el) {
            el = document.createElement('div');
            el.id = 'seToastContainer';
            el.className = 'toast-container position-fixed top-0 end-0 p-3';
            el.style.zIndex = '1095';
            document.body.appendChild(el);
        }
        return el;
    }

    function toast(message, type = 'info', options = {}) {
        const cfg = CONFIG[type] || CONFIG.info;
        const container = getToastContainer();

        const toastEl = document.createElement('div');
        toastEl.className = 'toast se-luxury-toast border-0 show mb-2';
        toastEl.setAttribute('role', 'alert');
        toastEl.style.borderLeft = `4px solid ${cfg.accent}`;

        const actionHtml = options.actionText && options.actionUrl
            ? `<div class="mt-2"><a href="${options.actionUrl}" class="btn btn-se-primary btn-sm px-3 py-1">${options.actionText}</a></div>`
            : '';

        toastEl.innerHTML = `
            <div class="d-flex align-items-start gap-3 p-3">
                <div class="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                     style="width:36px;height:36px;background:${cfg.badgeBg};color:${cfg.badgeColor};">
                    <i class="bi ${cfg.icon} fs-6"></i>
                </div>
                <div class="flex-grow-1">
                    <div class="fw-bold small text-dark mb-1">${options.title || cfg.title}</div>
                    <div class="small text-secondary" style="line-height:1.45;">${escapeHtml(message)}</div>
                    ${actionHtml}
                </div>
                <button type="button" class="btn-close btn-sm mt-1" aria-label="Đóng"></button>
            </div>
        `;

        container.appendChild(toastEl);

        const closeBtn = toastEl.querySelector('.btn-close');
        const removeToast = () => {
            toastEl.classList.add('se-toast-hide');
            setTimeout(() => toastEl.remove(), 220);
        };
        closeBtn.addEventListener('click', removeToast);

        const duration = options.duration ?? 4200;
        if (duration > 0) {
            setTimeout(removeToast, duration);
        }
    }

    function confirmModal(message, options = {}) {
        return new Promise((resolve) => {
            let modalEl = document.getElementById('seConfirmModal');
            if (!modalEl) {
                modalEl = document.createElement('div');
                modalEl.id = 'seConfirmModal';
                modalEl.className = 'modal fade';
                modalEl.tabIndex = -1;
                modalEl.innerHTML = `
                    <div class="modal-dialog modal-dialog-centered" style="max-width: 430px;">
                        <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
                            <div class="modal-body p-4 text-center">
                                <div id="seConfirmIconWrap" class="mx-auto mb-3 rounded-circle d-flex align-items-center justify-content-center"
                                     style="width:56px;height:56px;background:#fef3c7;color:#b45309;">
                                    <i id="seConfirmIcon" class="bi bi-exclamation-triangle-fill fs-4"></i>
                                </div>
                                <h5 id="seConfirmTitle" class="fw-bold mb-2">Xác nhận thao tác</h5>
                                <p id="seConfirmMessage" class="text-secondary small mb-4"></p>
                                <div class="d-flex justify-content-center gap-2">
                                    <button type="button" id="seConfirmCancelBtn" class="btn btn-light border px-4 rounded-3" data-bs-dismiss="modal">Hủy bỏ</button>
                                    <button type="button" id="seConfirmOkBtn" class="btn btn-se-primary px-4 rounded-3 fw-semibold">Xác nhận</button>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
                document.body.appendChild(modalEl);
            }

            const titleEl = modalEl.querySelector('#seConfirmTitle');
            const msgEl = modalEl.querySelector('#seConfirmMessage');
            const okBtn = modalEl.querySelector('#seConfirmOkBtn');
            const cancelBtn = modalEl.querySelector('#seConfirmCancelBtn');
            const iconWrap = modalEl.querySelector('#seConfirmIconWrap');
            const iconEl = modalEl.querySelector('#seConfirmIcon');

            titleEl.textContent = options.title || 'Xác nhận thao tác';
            msgEl.textContent = message;
            okBtn.textContent = options.confirmText || 'Xác nhận';
            cancelBtn.textContent = options.cancelText || 'Hủy bỏ';

            if (options.variant === 'danger') {
                iconWrap.style.background = '#fee2e2';
                iconWrap.style.color = '#b91c1c';
                iconEl.className = 'bi bi-trash3-fill fs-4';
                okBtn.className = 'btn btn-danger px-4 rounded-3 fw-semibold';
            } else {
                iconWrap.style.background = '#dcfce7';
                iconWrap.style.color = '#14532d';
                iconEl.className = 'bi bi-question-circle-fill fs-4';
                okBtn.className = 'btn btn-se-primary px-4 rounded-3 fw-semibold';
            }

            const bsModal = bootstrap.Modal.getOrCreateInstance(modalEl);
            let settled = false;

            const onOk = () => {
                settled = true;
                cleanup();
                bsModal.hide();
                resolve(true);
            };
            const onHide = () => {
                if (!settled) {
                    cleanup();
                    resolve(false);
                }
            };
            const cleanup = () => {
                okBtn.removeEventListener('click', onOk);
                modalEl.removeEventListener('hidden.bs.modal', onHide);
            };

            okBtn.addEventListener('click', onOk);
            modalEl.addEventListener('hidden.bs.modal', onHide);
            bsModal.show();
        });
    }

    function escapeHtml(str) {
        return String(str)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }

    // Tự động gắn modal xác nhận cho các form có thuộc tính data-confirm
    document.addEventListener('submit', async (e) => {
        const form = e.target;
        if (!(form instanceof HTMLFormElement)) return;
        const confirmMsg = form.getAttribute('data-confirm');
        if (!confirmMsg || form.dataset.confirmed === '1') return;

        e.preventDefault();
        const confirmed = await confirmModal(confirmMsg, {
            title: form.getAttribute('data-confirm-title') || 'Xác nhận thao tác',
            confirmText: form.getAttribute('data-confirm-ok') || 'Xác nhận',
            variant: form.getAttribute('data-confirm-variant') || 'danger'
        });

        if (confirmed) {
            form.dataset.confirmed = '1';
            form.submit();
        }
    });

    // Chặn các alert() mặc định của trình duyệt nếu còn sót
    window.alert = (msg) => toast(String(msg ?? ''), 'info');

    return { toast, confirm: confirmModal };
})();

window.VJhillUI = VietChillUI;
