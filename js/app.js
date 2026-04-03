document.addEventListener('DOMContentLoaded', () => {
    // App Logic for Multi-View Standalone Cash Reporting

    const CASH_DATA_KEY = 'cash_denominations';
    let cashData = JSON.parse(localStorage.getItem(CASH_DATA_KEY) || '{}');

    // Split denominations into Notes and Coins with unique keys for overlaps
    const noteDenoms = ['500', '200', '100', '50', '20', '10', '5'];
    const coinDenoms = ['20c', '10c', '5c', '2', '1'];
    const denominations = [...noteDenoms, ...coinDenoms];

    const denomValues = {
        '500': 500, '200': 200, '100': 100, '50': 50, '20': 20, '10': 10, '5': 5,
        '20c': 20, '10c': 10, '5c': 5, '2': 2, '1': 1
    };

    let editingTransactionId = null;

    // Theme Management
    const themeSelect = document.getElementById('theme-select');
    const savedTheme = localStorage.getItem('app-theme') || 'default';
    document.body.setAttribute('data-theme', savedTheme);
    if (themeSelect) themeSelect.value = savedTheme;

    if (themeSelect) {
        themeSelect.addEventListener('change', (e) => {
            const theme = e.target.value;
            document.body.setAttribute('data-theme', theme);
            localStorage.setItem('app-theme', theme);
        });
    }

    // Global Date Management
    const dateInput = document.getElementById('global-date');
    if (dateInput) {
        const today = new Date().toISOString().split('T')[0];
        dateInput.value = today;
        dateInput.addEventListener('change', () => {
            editingTransactionId = null;
            renderCurrentView();
        });
    }

    const reportDateInput = document.getElementById('report-date');
    if (reportDateInput) {
        reportDateInput.addEventListener('change', () => {
            if (dateInput) {
                dateInput.value = reportDateInput.value;
                editingTransactionId = null;
                renderCurrentView();
            }
        });
    }

    // Navigation Logic
    const viewMeta = {
        'dashboard-view': { title: 'Dashboard', subtitle: 'Cash summary for the day' },
        'opening-cash-view': { title: 'Opening Cash', subtitle: 'Manage start-of-day balances' },
        'payment-view': { title: 'Payments (Out)', subtitle: 'Record outgoing cash' },
        'receipt-view': { title: 'Receipts (In)', subtitle: 'Record incoming cash' },
        'daily-report-view': { title: 'Daily Report', subtitle: 'Denomination summary for the day' },
        'date-report-view': { title: 'Date Report', subtitle: 'Receipt & Payment report for a specific date' },
        'closing-cash-view': { title: 'Closing Cash', subtitle: 'Calculated end-of-day denomination balance' },
        'all-party-ledger-view': { title: 'All Party Ledger', subtitle: 'Transaction totals per party' },
        'single-party-ledger-view': { title: 'Single Party Ledger', subtitle: 'Detailed transaction history' },
        'settings-view': { title: 'Settings', subtitle: 'Backup and application security' }
    };

    window.showView = (viewId) => {
        document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
        document.querySelectorAll('.nav-item').forEach(v => v.classList.remove('active'));

        const view = document.getElementById(viewId);
        const navItem = document.querySelector(`[data-view="${viewId}"]`);

        if (view) {
            view.style.display = 'block';
            view.style.animation = 'slideUp 0.3s ease-out';
            if (navItem) navItem.classList.add('active');

            // Update Header
            const meta = viewMeta[viewId];
            if (meta) {
                document.getElementById('view-title').textContent = meta.title;
                document.getElementById('view-subtitle').textContent = meta.subtitle;
            }

            // Render view-specific data
            renderViewData(viewId);
        }
    };

    function renderViewData(viewId) {
        updatePartySuggestions();
        if (viewId === 'dashboard-view') renderDashboard();
        if (viewId === 'opening-cash-view') renderOpeningTable();
        if (viewId === 'payment-view' && !editingTransactionId) renderEntryTable('pay-denom-table');
        if (viewId === 'receipt-view' && !editingTransactionId) renderEntryTable('rec-denom-table');
        if (viewId === 'daily-report-view') renderDailyReport();
        if (viewId === 'date-report-view') initDateReportView();
        if (viewId === 'closing-cash-view') renderClosingTable();
        if (viewId === 'all-party-ledger-view') renderAllPartyLedger();
        if (viewId === 'single-party-ledger-view') {
            document.getElementById('single-party-ledger-container').style.display = 'none';
        }
    }

    function renderCurrentView() {
        const activeNav = document.querySelector('.nav-item.active');
        if (activeNav) {
            renderViewData(activeNav.getAttribute('data-view'));
        }
    }

    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const view = item.getAttribute('data-view');
            editingTransactionId = null;
            showView(view);
        });
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            editingTransactionId = null;
            showView('opening-cash-view');
        }
    });

    function showToast(msg, color = '#10b981') {
        let toast = document.getElementById('app-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'app-toast';
            toast.style.cssText = `position:fixed;bottom:24px;right:24px;padding:10px 20px;border-radius:10px;font-weight:600;font-size:0.9rem;color:#fff;z-index:9999;opacity:0;transition:opacity 0.3s;pointer-events:none;`;
            document.body.appendChild(toast);
        }
        toast.textContent = msg;
        toast.style.background = color;
        toast.style.opacity = '1';
        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => { toast.style.opacity = '0'; }, 2000);
    }

    function addQtyInputListeners(input, tableId) {
        input.addEventListener('focus', function () {
            if (this.value === '0') this.value = '';
        });
        input.addEventListener('blur', function () {
            if (this.value === '') this.value = '0';
            updateTableTotals(tableId);
        });
        input.addEventListener('input', () => updateTableTotals(tableId));
    }

    function renderOpeningTable() {
        const tbody = document.querySelector('#opening-denom-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        const date = dateInput.value;
        const dayOpening = (cashData[date] && cashData[date].opening) || {};

        const renderBatch = (list, title) => {
            const sep = document.createElement('tr');
            sep.innerHTML = `<td colspan="3" style="background: rgba(99,102,241,0.08); font-size: 0.75rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; padding: 4px 8px;">${title}</td>`;
            tbody.appendChild(sep);
            list.forEach(k => {
                const val = denomValues[k];
                const tr = document.createElement('tr');
                const qty = dayOpening[k] || 0;
                tr.innerHTML = `
                    <td><span class="denom-label">${val}</span></td>
                    <td><input type="number" min="0" class="qty-input" data-key="${k}" value="${qty}"></td>
                    <td class="row-total">₹${(val * qty).toLocaleString()}</td>
                `;
                tbody.appendChild(tr);
            });
        };

        renderBatch(noteDenoms, '📄 Notes');
        renderBatch(coinDenoms, '🪙 Coins');

        tbody.querySelectorAll('.qty-input').forEach(input => {
            addQtyInputListeners(input, 'opening-denom-table');
        });
        updateTableTotals('opening-denom-table');
    }

    function renderEntryTable(tableId, counts = null) {
        const tbody = document.querySelector(`#${tableId} tbody`);
        if (!tbody) return;
        tbody.innerHTML = '';

        const renderBatch = (list, title) => {
            const sep = document.createElement('tr');
            sep.innerHTML = `<td colspan="3" style="background: rgba(99,102,241,0.08); font-size: 0.75rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; padding: 4px 8px;">${title}</td>`;
            tbody.appendChild(sep);
            list.forEach(k => {
                const val = denomValues[k];
                const tr = document.createElement('tr');
                const qty = counts ? (counts[k] || 0) : 0;
                tr.innerHTML = `
                    <td><span class="denom-label">${val}</span></td>
                    <td><input type="number" min="0" class="qty-input" data-key="${k}" value="${qty}"></td>
                    <td class="row-total">₹${(val * qty).toLocaleString()}</td>
                `;
                tbody.appendChild(tr);
            });
        };

        renderBatch(noteDenoms, '📄 Notes');
        renderBatch(coinDenoms, '🪙 Coins');

        tbody.querySelectorAll('.qty-input').forEach(input => {
            addQtyInputListeners(input, tableId);
        });
        updateTableTotals(tableId);
    }

    function updateTableTotals(tableId) {
        let total = 0;
        const tbody = document.querySelector(`#${tableId} tbody`);
        if (!tbody) return;
        tbody.querySelectorAll('tr').forEach(tr => {
            const denomElem = tr.querySelector('.qty-input');
            if (denomElem) {
                const key = denomElem.dataset.key;
                const val = denomValues[key];
                const qty = parseInt(denomElem.value) || 0;
                const rowTotal = val * qty;
                tr.querySelector('.row-total').textContent = `₹${rowTotal.toLocaleString()}`;
                total += rowTotal;
            }
        });
        const prefix = tableId.split('-')[0];
        const totalElem = document.getElementById(prefix + '-total');
        if (totalElem) totalElem.textContent = `₹${total.toLocaleString()}`;
        // Also sync the top total indicator
        const topTotalElem = document.getElementById(prefix + '-top-total');
        if (topTotalElem) topTotalElem.textContent = `₹${total.toLocaleString()}`;
    }

    window.saveOpeningDenomination = () => {
        const date = dateInput.value;
        if (!date) return alert('Select date.');

        const counts = {};
        document.querySelectorAll('#opening-denom-table .qty-input').forEach(input => {
            counts[input.dataset.key] = parseInt(input.value) || 0;
        });

        if (!cashData[date]) cashData[date] = { opening: {}, entries: [] };
        cashData[date].opening = counts;

        localStorage.setItem(CASH_DATA_KEY, JSON.stringify(cashData));
        alert('Opening balance saved.');
    };

    window.saveCashEntry = (type) => {
        const date = dateInput.value;
        if (!date) return alert('Select date.');

        const rawName = document.getElementById(type === 'payment' ? 'pay-party-name' : 'rec-party-name').value;
        if (!rawName) return alert('Enter Party Name.');
        const partyName = rawName.replace(/\b\w/g, c => c.toUpperCase()).trim();

        const counts = {};
        let total = 0;
        document.querySelectorAll(`#${type === 'payment' ? 'pay' : 'rec'}-denom-table .qty-input`).forEach(input => {
            const qty = parseInt(input.value) || 0;
            const key = input.dataset.key;
            counts[key] = qty;
            total += qty * denomValues[key];
        });

        if (total === 0) return alert('Enter quantities.');

        if (!cashData[date]) cashData[date] = { opening: {}, entries: [] };

        if (editingTransactionId) {
            const index = cashData[date].entries.findIndex(e => e.id === editingTransactionId);
            if (index !== -1) {
                cashData[date].entries[index] = {
                    ...cashData[date].entries[index],
                    partyName,
                    counts,
                    total,
                    timestamp: new Date().toISOString()
                };
                editingTransactionId = null;
                alert('Entry updated!');
            }
        } else {
            cashData[date].entries.push({
                id: Date.now(),
                type,
                partyName,
                counts,
                total,
                timestamp: new Date().toISOString()
            });
            alert('Entry saved!');
        }

        localStorage.setItem(CASH_DATA_KEY, JSON.stringify(cashData));

        // Reset and re-focus for next entry
        const partyInput = document.getElementById(type === 'payment' ? 'pay-party-name' : 'rec-party-name');
        partyInput.value = '';
        renderEntryTable(`${type === 'payment' ? 'pay' : 'rec'}-denom-table`);
        showToast(editingTransactionId ? '✓ Entry Updated!' : '✓ Entry Saved!');
        partyInput.focus();
    };

    function renderDailyReport() {
        const reportDateInput = document.getElementById('report-date');
        // Sync report-date with global-date if it exists
        if (reportDateInput && reportDateInput.value !== dateInput.value) {
            reportDateInput.value = dateInput.value;
        }

        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const tbody = document.querySelector('#daily-cash-report-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        let totalClosingAmt = 0;

        const rows = denominations.map(k => {
            const val = denomValues[k];
            const op = dayData.opening[k] || 0;
            const pay = dayData.entries.filter(e => e.type === 'payment').reduce((sum, e) => sum + (e.counts[k] || 0), 0);
            const rec = dayData.entries.filter(e => e.type === 'receipt').reduce((sum, e) => sum + (e.counts[k] || 0), 0);
            const close = op - pay + rec;
            return { val, op, pay, rec, close };
        });

        const renderBatch = (list, title) => {
            const sep = document.createElement('tr');
            sep.innerHTML = `<td colspan="7" style="background: rgba(99,102,241,0.08); font-size: 0.75rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; padding: 4px 8px;">${title}</td>`;
            tbody.appendChild(sep);
            list.forEach(k => {
                const r = rows[denominations.indexOf(k)];
                const tr = document.createElement('tr');
                tr.innerHTML = `
                <td><strong>${r.val}</strong></td>
                <td>${r.op}</td>
                <td style="color: #ef4444;">${r.pay}</td>
                <td style="color: #10b981;">${r.rec}</td>
                <td>${r.close}</td>
                <td>₹${(r.close * r.val).toLocaleString()}</td>
                <td class="actions-cell"></td>
            `;
                tbody.appendChild(tr);
                totalClosingAmt += r.close * r.val;
            });
        };

        renderBatch(noteDenoms, '📄 Notes');
        renderBatch(coinDenoms, '🪙 Coins');

        // Split Transaction Breakdown
        const renderTransactionHeader = (title, color) => {
            const h = document.createElement('tr');
            h.innerHTML = `<td colspan="7" style="background: rgba(255,255,255,0.05); font-weight: 700; color: ${color}; text-align: left; padding: 8px 12px; border-bottom: 2px solid ${color}33;">${title}</td>`;
            tbody.appendChild(h);
        };

        const receipts = dayData.entries.filter(e => e.type === 'receipt');
        const payments = dayData.entries.filter(e => e.type === 'payment');

        const recTotal = receipts.reduce((sum, e) => sum + e.total, 0);
        const payTotal = payments.reduce((sum, e) => sum + e.total, 0);

        if (receipts.length > 0) {
            renderTransactionHeader(`📥 Cash Received (In) — Sub-total: ₹${recTotal.toLocaleString()}`, '#10b981');
            receipts.forEach(e => {
                const tr = document.createElement('tr');
                const detailStr = denominations
                    .filter(k => e.counts[k] && e.counts[k] > 0)
                    .map(k => `${denomValues[k]}x${e.counts[k]}`)
                    .join(',');

                tr.innerHTML = `
                    <td colspan="2">
                        <div style="font-weight: 600;">${e.partyName}</div>
                        <div style="color: var(--text-secondary); font-size: 0.75rem; margin-top: 2px;">${detailStr || 'No denom detail'}</div>
                    </td>
                    <td colspan="3"><span class="badge" style="background: rgba(16, 185, 129, 0.1); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.2);">IN</span></td>
                    <td style="font-weight: 700; color: #10b981">₹${e.total.toLocaleString()}</td>
                    <td class="actions-cell">
                        <button class="btn-icon edit" onclick="editEntry('${date}', ${e.id})" title="Edit"><ion-icon name="create-outline"></ion-icon></button>
                        <button class="btn-icon delete" onclick="deleteEntry('${date}', ${e.id})" title="Delete"><ion-icon name="trash-outline"></ion-icon></button>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }

        if (payments.length > 0) {
            renderTransactionHeader(`📤 Cash Payments (Out) — Sub-total: ₹${payTotal.toLocaleString()}`, '#ef4444');
            payments.forEach(e => {
                const tr = document.createElement('tr');
                const detailStr = denominations
                    .filter(k => e.counts[k] && e.counts[k] > 0)
                    .map(k => `${denomValues[k]}x${e.counts[k]}`)
                    .join(',');

                tr.innerHTML = `
                    <td colspan="2">
                        <div style="font-weight: 600;">${e.partyName}</div>
                        <div style="color: var(--text-secondary); font-size: 0.75rem; margin-top: 2px;">${detailStr || 'No denom detail'}</div>
                    </td>
                    <td colspan="3"><span class="badge" style="background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2);">OUT</span></td>
                    <td style="font-weight: 700; color: #ef4444">₹${e.total.toLocaleString()}</td>
                    <td class="actions-cell">
                        <button class="btn-icon edit" onclick="editEntry('${date}', ${e.id})" title="Edit"><ion-icon name="create-outline"></ion-icon></button>
                        <button class="btn-icon delete" onclick="deleteEntry('${date}', ${e.id})" title="Delete"><ion-icon name="trash-outline"></ion-icon></button>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }

        if (receipts.length === 0 && payments.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="7" style="text-align:center; color: var(--text-secondary); padding: 20px;">No transactions recorded for this day.</td>`;
            tbody.appendChild(tr);
        }

        const closeTot = document.getElementById('closing-total-amt');
        if (closeTot) closeTot.textContent = `₹${totalClosingAmt.toLocaleString()}`;
    }

    window.editEntry = (date, id) => {
        const day = cashData[date];
        if (!day) return;
        const entry = day.entries.find(e => e.id === id);
        if (!entry) return;

        editingTransactionId = id;
        showView(entry.type === 'payment' ? 'payment-view' : 'receipt-view');

        document.getElementById(entry.type === 'payment' ? 'pay-party-name' : 'rec-party-name').value = entry.partyName;
        renderEntryTable(entry.type === 'payment' ? 'pay-denom-table' : 'rec-denom-table', entry.counts);
    };

    window.deleteEntry = (date, id) => {
        if (!confirm('Are you sure you want to delete this transaction?')) return;
        const day = cashData[date];
        if (day) {
            day.entries = day.entries.filter(e => e.id !== id);
            localStorage.setItem(CASH_DATA_KEY, JSON.stringify(cashData));
            renderCurrentView();
        }
    };

    // ─── DASHBOARD ─────────────────────────────────────────────────────
    function renderDashboard() {
        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };

        // Opening total
        const openingTotal = denominations.reduce((s, k) => s + denomValues[k] * (dayData.opening[k] || 0), 0);

        // Payment total and counts
        const payTotals = {};
        let paymentTotal = 0;
        (dayData.entries || []).filter(e => e.type === 'payment').forEach(e => {
            denominations.forEach(k => { payTotals[k] = (payTotals[k] || 0) + (e.counts[k] || 0); });
            paymentTotal += e.total;
        });

        // Receipt total and counts
        const recTotals = {};
        let receiptTotal = 0;
        (dayData.entries || []).filter(e => e.type === 'receipt').forEach(e => {
            denominations.forEach(k => { recTotals[k] = (recTotals[k] || 0) + (e.counts[k] || 0); });
            receiptTotal += e.total;
        });

        // Balance = opening - paid + received
        const balance = openingTotal - paymentTotal + receiptTotal;

        // Update cards
        document.getElementById('dash-opening').textContent = '₹' + openingTotal.toLocaleString();
        document.getElementById('dash-payment').textContent = '₹' + paymentTotal.toLocaleString();
        document.getElementById('dash-receipt').textContent = '₹' + receiptTotal.toLocaleString();
        document.getElementById('dash-balance').textContent = '₹' + balance.toLocaleString();

        // Store computed data for detail panel
        window._dashData = { date, dayData, openingTotal, payTotals, paymentTotal, recTotals, receiptTotal, balance };
        document.getElementById('dash-denom-panel').style.display = 'none';
    }

    window.showDenomDetail = (type) => {
        const d = window._dashData;
        if (!d) return;
        const panel = document.getElementById('dash-denom-panel');
        const tbody = document.querySelector('#dash-denom-table tbody');
        const titleEl = document.getElementById('dash-denom-title');
        const totalEl = document.getElementById('dash-denom-total');
        panel.style.display = 'block';
        tbody.innerHTML = '';

        const titles = { opening: 'Opening Cash', payment: 'Payments (Out)', receipt: 'Receipts (In)', closing: 'Cash Balance (Closing)' };
        titleEl.textContent = titles[type] || 'Detail';

        let grandTotal = 0;

        const renderItems = (list, sectionTitle) => {
            const sep = document.createElement('tr');
            sep.innerHTML = `<td colspan="3" style="background:rgba(99,102,241,0.08);font-size:0.75rem;font-weight:700;color:var(--text-secondary);padding:3px 8px;">${sectionTitle}</td>`;
            tbody.appendChild(sep);

            list.forEach(key => {
                const val = denomValues[key];
                let qty = 0;
                if (type === 'opening') qty = d.dayData.opening[key] || 0;
                if (type === 'payment') qty = d.payTotals[key] || 0;
                if (type === 'receipt') qty = d.recTotals[key] || 0;
                if (type === 'closing') {
                    const op = d.dayData.opening[key] || 0;
                    const pay = d.payTotals[key] || 0;
                    const rec = d.recTotals[key] || 0;
                    qty = op - pay + rec;
                }

                const amt = qty * val;
                grandTotal += amt;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><span class="denom-label">${val}</span></td>
                    <td style="text-align:center;font-weight:600;color:${qty < 0 ? '#ef4444' : 'var(--text-primary)'}">${qty}</td>
                    <td style="font-weight:bold;color:${qty < 0 ? '#ef4444' : 'var(--accent)'}">₹${amt.toLocaleString()}</td>
                `;
                tbody.appendChild(tr);
            });
        };

        renderItems(noteDenoms, '📄 Notes');
        renderItems(coinDenoms, '🪙 Coins');

        totalEl.textContent = '₹' + grandTotal.toLocaleString();
        panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    // Closing Cash
    function renderClosingTable() {
        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const tbody = document.querySelector('#closing-denom-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        let totalClosing = 0;

        const renderBatch = (list, title) => {
            const sep = document.createElement('tr');
            sep.innerHTML = `<td colspan="3" style="background: rgba(99,102,241,0.08); font-size: 0.75rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; padding: 4px 8px;">${title}</td>`;
            tbody.appendChild(sep);

            list.forEach(k => {
                const val = denomValues[k];
                const op = parseInt(dayData.opening[k] || 0);
                const pay = dayData.entries.filter(e => e.type === 'payment').reduce((s, e) => s + (parseInt(e.counts[k]) || 0), 0);
                const rec = dayData.entries.filter(e => e.type === 'receipt').reduce((s, e) => s + (parseInt(e.counts[k]) || 0), 0);

                const qty = op - pay + rec;
                const amt = qty * val;
                totalClosing += amt;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><span class="denom-label">${val}</span></td>
                    <td style="text-align: center; font-weight: 600; color: ${qty < 0 ? '#ef4444' : 'var(--text-primary)'}">${qty}</td>
                    <td style="font-weight: bold; color: ${qty < 0 ? '#ef4444' : 'var(--accent)'}">₹${amt.toLocaleString()}</td>
                `;
                tbody.appendChild(tr);
            });
        };

        renderBatch(noteDenoms, '📄 Notes');
        renderBatch(coinDenoms, '🪙 Coins');

        const totalElem = document.getElementById('closing-total');
        if (totalElem) totalElem.textContent = `₹${totalClosing.toLocaleString()}`;
    }

    let ledgerFilter = 'all'; // 'all' | 'payment' | 'receipt'

    window.setLedgerFilter = (filter) => {
        ledgerFilter = filter;
        // Update active tab UI
        document.querySelectorAll('.filter-tab').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.filter === filter);
        });
        renderAllPartyLedger();
    };

    // Ledger Logic
    function renderAllPartyLedger() {
        const tbody = document.querySelector('#all-party-ledger-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const partySummary = {};
        Object.values(cashData).forEach(day => {
            (day.entries || []).forEach(e => {
                const name = e.partyName.trim();
                if (!partySummary[name]) partySummary[name] = { paid: 0, received: 0 };
                if (e.type === 'payment') partySummary[name].paid += e.total;
                else partySummary[name].received += e.total;
            });
        });

        const sortedParties = Object.keys(partySummary).sort();
        sortedParties.forEach(name => {
            const data = partySummary[name];
            // Apply filter
            if (ledgerFilter === 'payment' && data.paid === 0) return;
            if (ledgerFilter === 'receipt' && data.received === 0) return;

            const net = data.received - data.paid;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${name}</strong></td>
                <td style="color: #ef4444;">${ledgerFilter === 'receipt' ? '--' : '₹' + data.paid.toLocaleString()}</td>
                <td style="color: #10b981;">${ledgerFilter === 'payment' ? '--' : '₹' + data.received.toLocaleString()}</td>
                <td style="font-weight: bold; color: ${net >= 0 ? '#10b981' : '#ef4444'}">₹${net.toLocaleString()}</td>
                <td style="text-align: right;">
                    <button class="btn btn-secondary btn-sm" onclick="viewPartyLedger('${name.replace(/'/g, "\\'")}')">View Details</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    window.viewPartyLedger = (name) => {
        showView('single-party-ledger-view');
        document.getElementById('ledger-party-search').value = name;
        renderSinglePartyLedger();
    };

    window.renderSinglePartyLedger = () => {
        const searchName = document.getElementById('ledger-party-search').value.trim();
        if (!searchName) return alert('Enter Party Name.');
        currentLedgerParty = searchName.replace(/\b\w/g, c => c.toUpperCase());

        const tbody = document.querySelector('#single-party-ledger-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const transactions = [];
        Object.keys(cashData).forEach(date => {
            cashData[date].entries.forEach(e => {
                if (e.partyName.trim().toLowerCase() === searchName.toLowerCase()) {
                    transactions.push({
                        id: e.id,
                        date: date,
                        type: e.type,
                        total: e.total,
                        counts: e.counts,
                        timestamp: e.timestamp
                    });
                }
            });
        });

        transactions.sort((a, b) => new Date(b.date) - new Date(a.date));

        transactions.forEach(t => {
            const tr = document.createElement('tr');
            const typeBadge = t.type === 'payment' ? '<span class="badge badge-payment">Out</span>' : '<span class="badge badge-receipt">In</span>';

            let denomBreakdown = '';
            if (t.counts) {
                denomBreakdown = denominations
                    .filter(k => (t.counts[k] || 0) > 0)
                    .map(k => {
                        const val = denomValues[k];
                        const label = coinDenoms.includes(k) ? `${val}c` : val;
                        return `<span class="denom-chip">${label}x${t.counts[k]}</span>`;
                    })
                    .join(' ');
            }

            tr.innerHTML = `
                <td>${Calculations.formatDate(t.date)}</td>
                <td>${typeBadge}</td>
                <td>
                    <div class="text-secondary" style="font-size: 0.8rem; margin-bottom: 4px;">${t.type.toUpperCase()}</div>
                    <div class="denom-chips-container">${denomBreakdown || '--'}</div>
                </td>
                <td style="font-weight: bold; color: ${t.type === 'payment' ? '#ef4444' : '#10b981'}">₹${t.total.toLocaleString()}</td>
                <td class="actions-cell">
                    <button class="btn-icon edit" onclick="editEntry('${t.date}', ${t.id})" title="Edit"><ion-icon name="create-outline"></ion-icon></button>
                    <button class="btn-icon delete" onclick="deleteEntry('${t.date}', ${t.id})" title="Delete"><ion-icon name="trash-outline"></ion-icon></button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        document.getElementById('single-party-ledger-title').textContent = `Ledger: ${searchName}`;
        document.getElementById('single-party-ledger-container').style.display = 'block';
    };

    function updatePartySuggestions() {
        const parties = new Set();
        Object.values(cashData).forEach(day => {
            day.entries.forEach(e => parties.add(e.partyName.trim()));
        });
        const datalist = document.getElementById('party-suggestions');
        if (datalist) {
            datalist.innerHTML = Array.from(parties).sort().map(p => `<option value="${p}">`).join('');
        }
    }

    // Security Logic
    const checkAppSecurity = () => {
        const password = localStorage.getItem('app_password');
        if (password) {
            document.getElementById('login-modal').style.display = 'flex';
        } else {
            renderSecurityArea();
            showView('opening-cash-view');
        }
    };

    window.verifyLogin = () => {
        const input = document.getElementById('login-password').value;
        const saved = localStorage.getItem('app_password');
        if (input === saved) {
            document.getElementById('login-modal').style.display = 'none';
            renderSecurityArea();
            showView('opening-cash-view');
        } else {
            const err = document.getElementById('login-error');
            err.style.display = 'block';
            setTimeout(() => err.style.display = 'none', 2000);
        }
    };

    const renderSecurityArea = () => {
        const area = document.getElementById('password-setup-area');
        if (!area) return;
        const hasPassword = !!localStorage.getItem('app_password');

        if (!hasPassword) {
            area.innerHTML = `
                <div class="form-group">
                    <label>Set Access Password</label>
                    <input type="password" id="new-app-password" class="form-control" placeholder="Enter password">
                </div>
                <button class="btn btn-primary btn-sm" onclick="setAppPassword()">Enable Protection</button>
            `;
        } else {
            area.innerHTML = `
                <p style="font-size: 0.85rem; color: #10b981; margin-bottom: 10px;">✓ Protection Active</p>
                <button class="btn btn-secondary btn-sm" onclick="clearAppPassword()" style="background: #ef4444; color: #fff;">Disable Protection</button>
            `;
        }
    };

    window.setAppPassword = () => {
        const pass = document.getElementById('new-app-password').value;
        if (!pass) return alert('Enter password.');
        localStorage.setItem('app_password', pass);
        location.reload();
    };

    window.clearAppPassword = () => {
        if (confirm('Disable password?')) {
            localStorage.removeItem('app_password');
            renderSecurityArea();
        }
    };

    // Backup
    const btnExport = document.getElementById('btn-export');
    if (btnExport) {
        btnExport.onclick = () => {
            const blob = new Blob([JSON.stringify({ cash_denominations: cashData }, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cash_pro_backup_${new Date().toISOString().split('T')[0]}.json`;
            a.click();
        };
    }

    const importFile = document.getElementById('import-file');
    if (importFile) {
        importFile.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const data = JSON.parse(event.target.result);
                    if (data.cash_denominations) {
                        localStorage.setItem('cash_denominations', JSON.stringify(data.cash_denominations));
                        alert('Restored!');
                        location.reload();
                    }
                } catch (e) { alert('Error!'); }
            };
            reader.readAsText(file);
        };
    }

    // ─── DATE REPORT ────────────────────────────────────────────────────
    function initDateReportView() {
        const picker = document.getElementById('date-report-picker');
        if (picker && dateInput && !picker.value) {
            picker.value = dateInput.value;
        }
        // Hide all result sections until user clicks Show
        ['date-report-totals', 'date-report-rec-section', 'date-report-pay-section', 'date-report-empty'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    }

    window.renderDateReport = () => {
        const picker = document.getElementById('date-report-picker');
        if (!picker || !picker.value) { showToast('Please select a date!', '#ef4444'); return; }
        const date = picker.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };

        const receipts = dayData.entries.filter(e => e.type === 'receipt');
        const payments = dayData.entries.filter(e => e.type === 'payment');
        const recTotal = receipts.reduce((s, e) => s + e.total, 0);
        const payTotal = payments.reduce((s, e) => s + e.total, 0);

        const hasAny = receipts.length > 0 || payments.length > 0;

        // Empty state
        document.getElementById('date-report-empty').style.display = hasAny ? 'none' : 'block';

        // Totals summary
        const totalsEl = document.getElementById('date-report-totals');
        totalsEl.style.display = hasAny ? 'block' : 'none';
        document.getElementById('date-report-rec-total').textContent = '₹' + recTotal.toLocaleString();
        document.getElementById('date-report-pay-total').textContent = '₹' + payTotal.toLocaleString();

        // Build a row of denomination detail
        const buildDenomStr = (counts) => denominations
            .filter(k => (counts[k] || 0) > 0)
            .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${counts[k]}`)
            .join(',');

        // Receipts
        const recSection = document.getElementById('date-report-rec-section');
        const recTbody = document.querySelector('#date-report-rec-table tbody');
        recSection.style.display = receipts.length > 0 ? 'block' : 'none';
        recTbody.innerHTML = '';
        receipts.forEach((e, i) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="color:var(--text-secondary);">${i + 1}</td>
                <td style="font-weight:600;">${e.partyName}</td>
                <td style="font-size:0.82rem; color:var(--text-secondary);">${buildDenomStr(e.counts) || '--'}</td>
                <td style="font-weight:700; color:#10b981;">₹${e.total.toLocaleString()}</td>
            `;
            recTbody.appendChild(tr);
        });
        document.getElementById('date-report-rec-subtotal').textContent = '₹' + recTotal.toLocaleString();

        // Payments
        const paySection = document.getElementById('date-report-pay-section');
        const payTbody = document.querySelector('#date-report-pay-table tbody');
        paySection.style.display = payments.length > 0 ? 'block' : 'none';
        payTbody.innerHTML = '';
        payments.forEach((e, i) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="color:var(--text-secondary);">${i + 1}</td>
                <td style="font-weight:600;">${e.partyName}</td>
                <td style="font-size:0.82rem; color:var(--text-secondary);">${buildDenomStr(e.counts) || '--'}</td>
                <td style="font-weight:700; color:#ef4444;">₹${e.total.toLocaleString()}</td>
            `;
            payTbody.appendChild(tr);
        });
        document.getElementById('date-report-pay-subtotal').textContent = '₹' + payTotal.toLocaleString();
    };

    window.exportDateReportPDF = () => {
        const picker = document.getElementById('date-report-picker');
        if (!picker || !picker.value) { showToast('Select a date first!', '#ef4444'); return; }
        const date = picker.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const receipts = dayData.entries.filter(e => e.type === 'receipt');
        const payments = dayData.entries.filter(e => e.type === 'payment');
        const recTotal = receipts.reduce((s, e) => s + e.total, 0);
        const payTotal = payments.reduce((s, e) => s + e.total, 0);

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const pageW = doc.internal.pageSize.getWidth();

        // Header
        doc.setFillColor(99, 102, 241);
        doc.rect(0, 0, pageW, 28, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18); doc.setFont(undefined, 'bold');
        doc.text('Receipt & Payment Report', pageW / 2, 12, { align: 'center' });
        doc.setFontSize(11); doc.setFont(undefined, 'normal');
        doc.text(`Date: ${Calculations.formatDate(date)}`, pageW / 2, 22, { align: 'center' });

        let curY = 36;

        // Summary boxes
        doc.setTextColor(60); doc.setFontSize(10);
        doc.setDrawColor(16, 185, 129); doc.setLineWidth(0.5);
        doc.roundedRect(14, curY, (pageW - 32) / 2, 16, 2, 2, 'S');
        doc.setTextColor(16, 185, 129); doc.setFont(undefined, 'bold');
        doc.text('Total Receipts (In)', 18, curY + 6);
        doc.setFontSize(12);
        doc.text('Rs. ' + recTotal.toLocaleString(), 18, curY + 13);

        const col2X = 14 + (pageW - 32) / 2 + 4;
        doc.setDrawColor(239, 68, 68); doc.setLineWidth(0.5);
        doc.roundedRect(col2X, curY, (pageW - 32) / 2, 16, 2, 2, 'S');
        doc.setTextColor(239, 68, 68); doc.setFontSize(10);
        doc.text('Total Payments (Out)', col2X + 4, curY + 6);
        doc.setFontSize(12);
        doc.text('Rs. ' + payTotal.toLocaleString(), col2X + 4, curY + 13);

        curY += 24;
        doc.setFont(undefined, 'normal');

        const buildDenomStrPDF = (counts) => denominations
            .filter(k => (counts[k] || 0) > 0)
            .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${counts[k]}`)
            .join(',');

        if (receipts.length > 0) {
            doc.setTextColor(16, 185, 129); doc.setFontSize(11); doc.setFont(undefined, 'bold');
            doc.text('Cash Receipts (In)', 14, curY + 5);
            doc.autoTable({
                head: [['#', 'Party Name', 'Denomination Detail', 'Amount (Rs.)']],
                body: receipts.map((e, i) => [
                    i + 1,
                    e.partyName,
                    buildDenomStrPDF(e.counts) || '--',
                    e.total.toLocaleString()
                ]).concat([[
                    { content: '', colSpan: 2, styles: {} },
                    { content: 'Sub-Total', styles: { fontStyle: 'bold', textColor: [16, 185, 129] } },
                    { content: 'Rs. ' + recTotal.toLocaleString(), styles: { fontStyle: 'bold', textColor: [16, 185, 129] } }
                ]]),
                startY: curY + 8,
                theme: 'striped',
                headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] },
                columnStyles: { 2: { cellWidth: 70 } },
                margin: { left: 14, right: 14 }
            });
            curY = doc.lastAutoTable.finalY + 10;
        }

        if (payments.length > 0) {
            doc.setTextColor(239, 68, 68); doc.setFontSize(11); doc.setFont(undefined, 'bold');
            doc.text('Cash Payments (Out)', 14, curY + 5);
            doc.autoTable({
                head: [['#', 'Party Name', 'Denomination Detail', 'Amount (Rs.)']],
                body: payments.map((e, i) => [
                    i + 1,
                    e.partyName,
                    buildDenomStrPDF(e.counts) || '--',
                    e.total.toLocaleString()
                ]).concat([[
                    { content: '', colSpan: 2, styles: {} },
                    { content: 'Sub-Total', styles: { fontStyle: 'bold', textColor: [239, 68, 68] } },
                    { content: 'Rs. ' + payTotal.toLocaleString(), styles: { fontStyle: 'bold', textColor: [239, 68, 68] } }
                ]]),
                startY: curY + 8,
                theme: 'striped',
                headStyles: { fillColor: [239, 68, 68], textColor: [255, 255, 255] },
                columnStyles: { 2: { cellWidth: 70 } },
                margin: { left: 14, right: 14 }
            });
            curY = doc.lastAutoTable.finalY + 6;
        }

        if (receipts.length === 0 && payments.length === 0) {
            doc.setTextColor(150); doc.setFontSize(11); doc.setFont(undefined, 'normal');
            doc.text('No transactions found for this date.', pageW / 2, curY + 10, { align: 'center' });
        }

        // Footer
        doc.setFontSize(8); doc.setTextColor(170);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, pageW / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });

        doc.save(`receipt_payment_report_${date}.pdf`);
        showToast('PDF Downloaded!', '#10b981');
    };

    window.downloadCashReportPDF = () => {
        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        doc.setFontSize(20);
        doc.text(`Daily Cash Report`, 14, 20);
        doc.setFontSize(12);
        doc.text(`Date: ${Calculations.formatDate(date)}`, 14, 30);

        const rows = [];
        const addBatch = (list, title) => {
            rows.push([{ content: title, colSpan: 6, styles: { fillColor: [240, 240, 240], fontStyle: 'bold' } }]);
            list.forEach(k => {
                const val = denomValues[k];
                const op = dayData.opening[k] || 0;
                const pay = dayData.entries.filter(e => e.type === 'payment').reduce((sum, e) => sum + (e.counts[k] || 0), 0);
                const rec = dayData.entries.filter(e => e.type === 'receipt').reduce((sum, e) => sum + (e.counts[k] || 0), 0);
                const close = op - pay + rec;
                rows.push([val + (coinDenoms.includes(k) ? 'c' : ''), op, pay, rec, close, `Rs. ${(close * val).toLocaleString()}`]);
            });
        };

        addBatch(noteDenoms, 'Notes');
        addBatch(coinDenoms, 'Coins');

        doc.autoTable({
            head: [['Denom', 'Opening', 'Out', 'In', 'Closing', 'Amount']],
            body: rows,
            startY: 40,
            theme: 'striped',
            headStyles: { fillColor: [99, 102, 241] }
        });

        doc.save(`cash_report_${date}.pdf`);
    };

    // ─── EXPORT: All Party Ledger ──────────────────────────────────────
    window.exportAllPartyPDF = () => {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'landscape' });
        const today = new Date().toLocaleDateString('en-IN');

        doc.setFontSize(16); doc.setTextColor(99, 102, 241);
        doc.text('All Party Ledger Report', 14, 14);
        doc.setFontSize(10); doc.setTextColor(100);
        doc.text(`Generated: ${today}  |  Filter: ${ledgerFilter.toUpperCase()}`, 14, 21);

        // Collect party summary grouped by date
        const partySummary = {};
        Object.keys(cashData).sort().forEach(date => {
            (cashData[date].entries || []).forEach(e => {
                const name = e.partyName.trim();
                if (!partySummary[name]) partySummary[name] = [];
                partySummary[name].push({ date, type: e.type, total: e.total });
            });
        });

        let startY = 28;
        Object.keys(partySummary).sort().forEach(name => {
            const rows = partySummary[name];
            if (ledgerFilter === 'payment' && !rows.some(r => r.type === 'payment')) return;
            if (ledgerFilter === 'receipt' && !rows.some(r => r.type === 'receipt')) return;

            const totalPaid = rows.filter(r => r.type === 'payment').reduce((s, r) => s + r.total, 0);
            const totalRec = rows.filter(r => r.type === 'receipt').reduce((s, r) => s + r.total, 0);

            doc.setFontSize(11); doc.setTextColor(60, 60, 60);
            doc.text(`Party: ${name}`, 14, startY + 5);

            doc.autoTable({
                head: [['Date', 'Type', 'Amount (Rs.)']],
                body: rows.map(r => [
                    Calculations.formatDate(r.date),
                    r.type === 'payment' ? 'Payment (Out)' : 'Receipt (In)',
                    r.total.toLocaleString()
                ]).concat([[
                    { content: 'Total Paid', colSpan: 1, styles: { fontStyle: 'bold' } },
                    { content: 'Total Received', styles: { fontStyle: 'bold' } },
                    { content: `${totalPaid.toLocaleString()} / ${totalRec.toLocaleString()}`, styles: { fontStyle: 'bold' } }
                ]]),
                startY: startY + 8,
                theme: 'striped',
                headStyles: { fillColor: [99, 102, 241] },
                margin: { left: 14, right: 14 },
                tableWidth: 'auto',
                didParseCell: (data) => {
                    if (data.row.index === data.table.body.length - 1) {
                        data.cell.styles.fillColor = [240, 240, 255];
                    }
                }
            });
            startY = doc.lastAutoTable.finalY + 8;
            if (startY > 180) { doc.addPage(); startY = 14; }
        });

        doc.save(`all_party_ledger_${new Date().toISOString().split('T')[0]}.pdf`);
    };

    window.exportAllPartyExcel = () => {
        const wb = XLSX.utils.book_new();
        const partySummary = {};
        Object.keys(cashData).sort().forEach(date => {
            (cashData[date].entries || []).forEach(e => {
                const name = e.partyName.trim();
                if (!partySummary[name]) partySummary[name] = [];
                partySummary[name].push({ date, type: e.type, total: e.total });
            });
        });

        // One sheet with all parties
        const rows = [['Party Name', 'Date', 'Type', 'Amount']];
        Object.keys(partySummary).sort().forEach(name => {
            const txns = partySummary[name];
            if (ledgerFilter === 'payment' && !txns.some(r => r.type === 'payment')) return;
            if (ledgerFilter === 'receipt' && !txns.some(r => r.type === 'receipt')) return;
            txns.forEach(r => {
                if (ledgerFilter !== 'all' && r.type !== ledgerFilter) return;
                rows.push([name, Calculations.formatDate(r.date), r.type === 'payment' ? 'Payment Out' : 'Receipt In', r.total]);
            });
            const paid = txns.filter(r => r.type === 'payment').reduce((s, r) => s + r.total, 0);
            const rec = txns.filter(r => r.type === 'receipt').reduce((s, r) => s + r.total, 0);
            rows.push([name + ' TOTAL', '', 'Paid: ' + paid + ' | Rec: ' + rec, paid - rec]);
            rows.push([]);
        });

        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 16 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, 'All Party Ledger');
        XLSX.writeFile(wb, `all_party_ledger_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    // ─── EXPORT: Single Party Ledger ───────────────────────────────────
    let currentLedgerParty = '';

    window.exportSinglePartyPDF = () => {
        const partyName = currentLedgerParty || document.getElementById('ledger-party-search').value.trim();
        if (!partyName) return showToast('Select a party first!', '#ef4444');
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        doc.setFontSize(16); doc.setTextColor(99, 102, 241);
        doc.text(`Party Ledger: ${partyName}`, 14, 14);
        doc.setFontSize(10); doc.setTextColor(100);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, 14, 21);

        const rows = [];
        let totalPaid = 0, totalRec = 0;
        Object.keys(cashData).sort().forEach(date => {
            (cashData[date].entries || []).forEach(e => {
                if (e.partyName.trim().toLowerCase() !== partyName.toLowerCase()) return;
                const denomStr = denominations
                    .filter(k => (e.counts[k] || 0) > 0)
                    .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`)
                    .join(',');
                rows.push([
                    Calculations.formatDate(date),
                    e.type === 'payment' ? 'Payment (Out)' : 'Receipt (In)',
                    denomStr || '--',
                    `Rs. ${e.total.toLocaleString()}`
                ]);
                if (e.type === 'payment') totalPaid += e.total;
                else totalRec += e.total;
            });
        });

        doc.autoTable({
            head: [['Date', 'Type', 'Denominations', 'Amount']],
            body: rows.concat([[
                { content: 'TOTAL PAID', styles: { fontStyle: 'bold' } },
                { content: `Rs. ${totalPaid.toLocaleString()}`, styles: { fontStyle: 'bold', textColor: [239, 68, 68] } },
                { content: 'TOTAL RECEIVED', styles: { fontStyle: 'bold' } },
                { content: `Rs. ${totalRec.toLocaleString()}`, styles: { fontStyle: 'bold', textColor: [16, 185, 129] } }
            ]]),
            startY: 26,
            theme: 'striped',
            headStyles: { fillColor: [99, 102, 241] },
            columnStyles: { 2: { cellWidth: 70 } }
        });

        doc.save(`ledger_${partyName.replace(/\s/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
    };

    window.exportSinglePartyExcel = () => {
        const partyName = currentLedgerParty || document.getElementById('ledger-party-search').value.trim();
        if (!partyName) return showToast('Select a party first!', '#ef4444');

        const rows = [['Party', 'Date', 'Type', 'Denominations', 'Amount']];
        let totalPaid = 0, totalRec = 0;
        Object.keys(cashData).sort().forEach(date => {
            (cashData[date].entries || []).forEach(e => {
                if (e.partyName.trim().toLowerCase() !== partyName.toLowerCase()) return;
                const denomStr = denominations
                    .filter(k => (e.counts[k] || 0) > 0)
                    .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`)
                    .join(',');
                rows.push([partyName, Calculations.formatDate(date), e.type === 'payment' ? 'Payment Out' : 'Receipt In', denomStr, e.total]);
                if (e.type === 'payment') totalPaid += e.total;
                else totalRec += e.total;
            });
        });
        rows.push([]);
        rows.push(['Total Paid', totalPaid, 'Total Received', totalRec, 'Net', totalRec - totalPaid]);

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 20 }, { wch: 14 }, { wch: 16 }, { wch: 40 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, partyName.substring(0, 31));
        XLSX.writeFile(wb, `ledger_${partyName.replace(/\s/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    // Initialize
    checkAppSecurity();
});
