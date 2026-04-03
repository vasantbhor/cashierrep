document.addEventListener('DOMContentLoaded', () => {
    // App Logic for Multi-View Standalone Cash Reporting

    const CASH_DATA_KEY = 'cash_denominations';
    let cashData = JSON.parse(localStorage.getItem(CASH_DATA_KEY) || '{}');

    // --- Automated Native Electron Storage ---
    // No more manual file picking or permission prompts.

    function updateDBStatusUI(status, fileName = 'cash_data_db.json') {
        const statusEl = document.getElementById('db-status-indicator');
        if (!statusEl) return;

        statusEl.innerHTML = `<span style="display:flex;align-items:center;gap:4px;color:#10b981;background:rgba(16,185,129,0.1);padding:4px 8px;border-radius:12px;font-size:0.8rem;cursor:default;" title="Last auto-save: ${new Date().toLocaleTimeString()}"><div style="width:8px;height:8px;border-radius:50%;background:#10b981;"></div> Auto-Storage: ON</span>`;
    }

    async function initDBConnection() {
        try {
            await loadFromDB();
            updateDBStatusUI('connected');
        } catch (e) {
            console.error("Auto DB Init Error:", e);
            updateDBStatusUI('local');
        }
    }

    // Dummy functions for backward compatibility if called from HTML
    window.promptConnectDB = async () => { showToast('Auto-Storage is already enabled'); };
    window.promptCreateDB = async () => { showToast('Auto-Storage is already enabled'); };
    window.disconnectDB = async () => { alert('Auto-Storage is built-in and cannot be disconnected.'); };
    window.restoreDBConnection = async () => { await initDBConnection(); };

    async function loadFromDB() {
        console.log("Auto-loading from native DB...");
        try {
            const data = await window.electronAPI.loadDB();
            if (data) {
                if (data.cash_denominations) {
                    cashData = data.cash_denominations;
                } else {
                    cashData = data;
                }
                localStorage.setItem(CASH_DATA_KEY, JSON.stringify(cashData));
                console.log("DB Loaded successfully.");
            }
        } catch (e) {
            console.error('Error reading from native DB:', e);
            throw e;
        }
    }

    async function persistData() {
        // Always save to localStorage as a fallback
        localStorage.setItem(CASH_DATA_KEY, JSON.stringify(cashData));

        try {
            console.log('--- Triggering Native Auto-Save ---');
            const result = await window.electronAPI.saveDB({ cash_denominations: cashData });
            if (result) {
                console.log('✓ Native Save Successful');
                updateDBStatusUI('connected');
            }
        } catch (e) {
            console.error("Native DB Write Error:", e);
            showToast("⚠️ Global Save Failed! Saved to local backup.", "#ef4444");
        }
    }

    async function reloadCashData() {
        // In local flow, just read localStorage. In DB flow, we'll rely on the memory `cashData` 
        // which we keep perfectly in sync, but we CAN reload if we suspect external changes.
        // For performance, we'll mostly rely on memory + persist unless explicit reload.
        cashData = JSON.parse(localStorage.getItem(CASH_DATA_KEY) || '{}');
    }

    // Initialize DB Connection Process
    initDBConnection();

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
        dateInput.addEventListener('change', async () => {
            editingTransactionId = null;
            await reloadCashData();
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
        'exchange-view': { title: 'Denomination Exchange', subtitle: 'Swap denominations' },
        'daily-report-view': { title: 'Daily Report', subtitle: 'Denomination summary for the day' },
        'date-report-view': { title: 'Date Report', subtitle: 'Receipt & Payment report for a specific date' },
        'closing-cash-view': { title: 'Closing Cash', subtitle: 'Calculated end-of-day denomination balance' },
        'all-party-ledger-view': { title: 'All Party Ledger', subtitle: 'Transaction totals per party' },
        'single-party-ledger-view': { title: 'Single Party Ledger', subtitle: 'Detailed transaction history' },
        'all-reset-view': { title: 'Factory Reset', subtitle: 'Wipe all application data' },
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
            reloadCashData().then(() => {
                renderViewData(viewId);
            });
        }
    };

    function renderViewData(viewId) {
        updatePartySuggestions();
        if (viewId === 'dashboard-view') renderDashboard();
        if (viewId === 'opening-cash-view') renderOpeningTable();
        if (viewId === 'payment-view' && !editingTransactionId) renderEntryTable('pay-denom-table');
        if (viewId === 'receipt-view' && !editingTransactionId) renderEntryTable('rec-denom-table');
        if (viewId === 'exchange-view') resetExchange();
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
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                const inputs = Array.from(document.querySelectorAll(`#${tableId} .qty-input`));
                const index = inputs.indexOf(this);
                if (index > -1 && index < inputs.length - 1) {
                    inputs[index + 1].focus();
                } else if (index === inputs.length - 1) {
                    this.blur();
                }
            }
        });
    }

    function renderOpeningTable() {
        const tbody = document.querySelector('#opening-denom-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';
        const date = dateInput.value;
        
        // Get effective opening (either specific for today or inherited from previous days)
        const dayOpening = getEffectiveOpening(date);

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

        updateTableTotals('opening-denom-table');

        tbody.querySelectorAll('.qty-input').forEach(input => {
            addQtyInputListeners(input, 'opening-denom-table');
        });

        // Update source info display
        const sourceInfo = document.getElementById('opening-source-info');
        const sourceDate = getOpeningSourceDate(date);
        if (sourceInfo && sourceDate) {
            if (sourceDate === date) {
                sourceInfo.style.display = 'block';
                sourceInfo.innerHTML = `<ion-icon name="checkmark-circle" style="color:#10b981; vertical-align:middle;"></ion-icon> Using manually saved balance for this date.`;
            } else {
                const [y, m, d] = sourceDate.split('-');
                
                // Count transactions in range
                let txCount = 0;
                const rangeKeys = Object.keys(cashData)
                    .filter(dk => /^\d{4}-\d{2}-\d{2}$/.test(dk))
                    .filter(dk => dk >= sourceDate && dk < date);
                rangeKeys.forEach(dk => {
                    txCount += (cashData[dk].entries || []).length;
                });

                sourceInfo.style.display = 'block';
                sourceInfo.innerHTML = `
                    <ion-icon name="information-circle" style="color:var(--accent); vertical-align:middle;"></ion-icon> 
                    <strong>Suggested Plan:</strong> Carrying forward from <strong>${d}/${m}/${y}</strong>.<br>
                    <span style="display:inline-block; margin-top:2px; opacity:0.9;">Includes <strong>${txCount}</strong> transaction(s) recorded between <strong>${d}/${m}/${y}</strong> and <strong>Yesterday</strong>.</span>
                `;
            }
        } else if (sourceInfo) {
            sourceInfo.style.display = 'none';
        }

        // Update date display
        const dateDisplay = document.getElementById('opening-date-display');
        if (dateDisplay) {
            const [y, m, d] = date.split('-');
            dateDisplay.textContent = `${d}/${m}/${y}`;
        }
    }

    function getOpeningSourceDate(date) {
        // Find most recent date <= date that has EXPLICIT, NON-ZERO opening balance
        const sortedDates = Object.keys(cashData)
            .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
            .filter(d => {
                if (d > date) return false;
                const day = cashData[d];
                if (!day || !day.opening) return false;
                // It's a source only if it has at least one non-zero denomination
                return Object.values(day.opening).some(v => (parseInt(v) || 0) > 0);
            })
            .sort((a, b) => b.localeCompare(a));
        return sortedDates.length > 0 ? sortedDates[0] : null;
    }

    function getEffectiveOpeningDenom(date, k, precalcSourceDate = null) {
        const sourceDate = precalcSourceDate || getOpeningSourceDate(date);
        if (!sourceDate) return 0;

        let total = parseInt(cashData[sourceDate].opening[k]) || 0;
        
        // If sourceDate is today, it's an explicit manual opening for today
        if (sourceDate === date) return total;

        // Otherwise, add up all changes between sourceDate and (date - 1)
        const dateKeys = Object.keys(cashData)
            .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
            .filter(d => d >= sourceDate && d < date)
            .sort((a, b) => a.localeCompare(b));

        dateKeys.forEach(d => {
            const day = cashData[d];
            if (!day || !day.entries) return;
            day.entries.forEach(e => {
                if (e.type === 'payment') total -= (parseInt(e.counts[k]) || 0);
                else if (e.type === 'receipt') {
                    total += (parseInt(e.counts[k]) || 0);
                    if (e.returnCounts) total -= (parseInt(e.returnCounts[k]) || 0);
                }
                else if (e.type === 'exchange') {
                    total -= (parseInt(e.payCounts[k]) || 0);
                    total += (parseInt(e.recCounts[k]) || 0);
                }
            });
        });

        return total;
    }

    function getEffectiveOpening(date) {
        const counts = {};
        const sourceDate = getOpeningSourceDate(date);
        denominations.forEach(k => {
            counts[k] = getEffectiveOpeningDenom(date, k, sourceDate);
        });
        return counts;
    }

    function getDenomClosingBalance(date, k) {
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const op = getEffectiveOpeningDenom(date, k);

        const pay = dayData.entries.filter(e => e.type === 'payment').reduce((s, e) => s + (parseInt(e.counts[k]) || 0), 0) +
            dayData.entries.filter(e => e.type === 'exchange').reduce((s, e) => s + (parseInt(e.payCounts[k]) || 0), 0) +
            dayData.entries.filter(e => e.type === 'receipt').reduce((s, e) => s + (e.returnCounts ? (parseInt(e.returnCounts[k]) || 0) : 0), 0);
        const rec = dayData.entries.filter(e => e.type === 'receipt').reduce((s, e) => s + (parseInt(e.counts[k]) || 0), 0) +
            dayData.entries.filter(e => e.type === 'exchange').reduce((s, e) => s + (parseInt(e.recCounts[k]) || 0), 0);
        return op - pay + rec;
    }

    function renderEntryTable(tableId, counts = null, returnCounts = null) {
        const tbody = document.querySelector(`#${tableId} tbody`);
        if (!tbody) return;
        tbody.innerHTML = '';

        const renderBatch = (list, title) => {
            const colSpan = tableId === 'rec-denom-table' ? 4 : 3;
            const sep = document.createElement('tr');
            sep.innerHTML = `<td colspan="${colSpan}" style="background: rgba(99,102,241,0.08); font-size: 0.75rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; padding: 4px 8px;">${title}</td>`;
            tbody.appendChild(sep);
            list.forEach(k => {
                const val = denomValues[k];
                const tr = document.createElement('tr');
                const qty = counts ? (counts[k] || 0) : 0;
                const retQty = returnCounts ? (returnCounts[k] || 0) : 0;

                let balanceBadge = '';
                if (tableId === 'pay-denom-table' && dateInput && dateInput.value) {
                    const bal = getDenomClosingBalance(dateInput.value, k);
                    const color = bal > 0 ? 'var(--text-secondary)' : '#ef4444';
                    balanceBadge = `<div style="font-size: 0.8rem; color: ${color}; margin-top: 2px;">Avail: <strong>${bal}</strong></div>`;
                }

                let retHtml = '';
                if (tableId === 'rec-denom-table') {
                    retHtml = `<td><input type="number" min="0" class="return-qty-input" data-key="${k}" value="${retQty}"></td>`;
                }

                tr.innerHTML = `
                    <td>
                        <span class="denom-label">${val}</span>
                        ${balanceBadge}
                    </td>
                    <td><input type="number" min="0" class="qty-input" data-key="${k}" value="${qty}"></td>
                    ${retHtml}
                    <td class="row-total">₹${((val * qty) - (val * retQty)).toLocaleString()}</td>
                `;
                tbody.appendChild(tr);
            });
        };

        renderBatch(noteDenoms, '📄 Notes');
        renderBatch(coinDenoms, '🪙 Coins');

        tbody.querySelectorAll('.qty-input, .return-qty-input').forEach(input => {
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
            const retElem = tr.querySelector('.return-qty-input');
            if (denomElem) {
                const key = denomElem.dataset.key;
                const val = denomValues[key];
                const qty = parseInt(denomElem.value) || 0;
                const retQty = retElem ? (parseInt(retElem.value) || 0) : 0;
                const rowTotal = (val * qty) - (val * retQty);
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
        reloadCashData();
        const date = dateInput.value;
        if (!date) return alert('Select date.');

        const counts = {};
        document.querySelectorAll('#opening-denom-table .qty-input').forEach(input => {
            counts[input.dataset.key] = parseInt(input.value) || 0;
        });

        if (!cashData[date]) cashData[date] = { opening: {}, entries: [] };
        cashData[date].opening = counts;

        // Persist to DB if connected
        persistData().then(() => {
            alert('Opening balance saved.');
            renderDashboard();
            renderOpeningTable();
        });
    };



    function setupEnterToTab(inputId, nextInputSelector) {
        const el = document.getElementById(inputId);
        if (el) {
            el.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const next = document.querySelector(nextInputSelector);
                    if (next) next.focus();
                }
            });
        }
    }

    // Bind Enter key for top-level form fields
    ['pay', 'rec'].forEach(prefix => {
        const partyInput = document.getElementById(`${prefix}-party-name`);
        if (partyInput) {
            partyInput.addEventListener('input', function(e) {
                const val = this.value;
                const match = val.match(/(.+?)\s*\((.+?)\)$/i);
                if (match) {
                    this.value = match[1].trim();
                    const accNoEl = document.getElementById(`${prefix}-account-no`);
                    if (accNoEl) accNoEl.value = match[2].trim();
                }
            });
            partyInput.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (this.value.trim()) {
                        const accNoEl = document.getElementById(`${prefix}-account-no`);
                        if (accNoEl && document.getElementById(`${prefix}-account-group`).style.display !== 'none') {
                            accNoEl.focus();
                        } else {
                            const firstQty = document.querySelector(`#${prefix}-denom-table .qty-input`);
                            if (firstQty) firstQty.focus();
                        }
                    }
                }
            });
        }
        setupEnterToTab(`${prefix}-account-no`, `#${prefix}-denom-table .qty-input`);
    });

    window.saveCashEntry = (type) => {
        reloadCashData();
        const date = dateInput.value;
        if (!date) return alert('Select date.');

        const prefix = type === 'payment' ? 'pay' : 'rec';
        const rawName = document.getElementById(`${prefix}-party-name`).value.trim();
        if (!rawName) return alert('Enter Party Name.');

        let partyName = rawName.replace(/\b\w/g, c => c.toUpperCase()).trim();
        let accountNo = '';

        // Extract Account No if present in the format "Party Name(12345)"
        const accMatch = rawName.match(/(.+?)\s*\((.+?)\)$/i);
        if (accMatch) {
            partyName = accMatch[1].replace(/\b\w/g, c => c.toUpperCase()).trim();
            accountNo = accMatch[2].trim();
        }

        const accountNoEl = document.getElementById(`${prefix}-account-no`);
        // If the separate account field is filled, it takes precedence
        if (accountNoEl && accountNoEl.value.trim()) {
            accountNo = accountNoEl.value.trim();
        }

        const counts = {};
        const returnCounts = {};
        let total = 0;
        let hasAnyQty = false;
        
        document.querySelectorAll(`#${prefix}-denom-table tbody tr`).forEach(tr => {
            const input = tr.querySelector('.qty-input');
            if (input) {
                const key = input.dataset.key;
                const qty = parseInt(input.value) || 0;
                if (qty > 0) hasAnyQty = true;
                counts[key] = qty;
                
                let retQty = 0;
                if (prefix === 'rec') {
                    const retInput = tr.querySelector('.return-qty-input');
                    retQty = retInput ? (parseInt(retInput.value) || 0) : 0;
                    if (retQty > 0) {
                        returnCounts[key] = retQty;
                        hasAnyQty = true;
                    }
                }
                
                total += (qty * denomValues[key]) - (retQty * denomValues[key]);
            }
        });

        if (!hasAnyQty) return alert('Enter quantities.');

        if (!cashData[date]) cashData[date] = { opening: {}, entries: [] };

        const entryBody = {
            partyName,
            accountNo,
            counts,
            total,
            timestamp: new Date().toISOString()
        };
        if (prefix === 'rec') {
            entryBody.returnCounts = returnCounts;
        }

        if (editingTransactionId) {
            const index = cashData[date].entries.findIndex(e => e.id === editingTransactionId);
            if (index !== -1) {
                cashData[date].entries[index] = {
                    ...cashData[date].entries[index],
                    ...entryBody
                };
                editingTransactionId = null;
            }
        } else {
            cashData[date].entries.push({
                id: Date.now(),
                type,
                ...entryBody
            });
        }

        persistData().then(() => {
            showToast('✓ Entry Saved!');
            updatePartySuggestions(); // Refresh suggestions

            // Reset and re-focus for next entry
            const partyInput = document.getElementById(`${prefix}-party-name`);
            partyInput.value = '';
            if (accountNoEl) accountNoEl.value = '';
            const accGroup = document.getElementById(`${prefix}-account-group`);
            renderEntryTable(`${prefix}-denom-table`);
            partyInput.focus();
        });
    };

    function renderDailyReport() {
        const reportDateInput = document.getElementById('report-date');
        // Sync report-date with global-date if it exists
        if (reportDateInput && reportDateInput.value !== dateInput.value) {
            reportDateInput.value = dateInput.value;
        }

        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const opCounts = getEffectiveOpening(date);

        const tbody = document.querySelector('#daily-cash-report-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        let totalClosingAmt = 0;

        const rows = denominations.map(k => {
            const val = denomValues[k];
            const op = opCounts[k] || 0;

            // Regular payments + Exchange (pay side)
            const pay = dayData.entries.filter(e => e.type === 'payment').reduce((sum, e) => sum + (e.counts[k] || 0), 0) +
                dayData.entries.filter(e => e.type === 'exchange').reduce((sum, e) => sum + (e.payCounts[k] || 0), 0) +
                dayData.entries.filter(e => e.type === 'receipt').reduce((sum, e) => sum + (e.returnCounts ? (e.returnCounts[k] || 0) : 0), 0);

            // Regular receipts + Exchange (rec side)
            const rec = dayData.entries.filter(e => e.type === 'receipt').reduce((sum, e) => sum + (e.counts[k] || 0), 0) +
                dayData.entries.filter(e => e.type === 'exchange').reduce((sum, e) => sum + (e.recCounts[k] || 0), 0);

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
                let detailStr = denominations
                    .filter(k => e.counts[k] && e.counts[k] > 0)
                    .map(k => `${denomValues[k]}x${e.counts[k]}`)
                    .join(',');
                if (e.returnCounts) {
                    const retStr = denominations
                        .filter(k => e.returnCounts[k] && e.returnCounts[k] > 0)
                        .map(k => `${denomValues[k]}x${e.returnCounts[k]}`)
                        .join(',');
                    if (retStr) {
                        detailStr = `<div style="color:#10b981;">IN: ${detailStr}</div><div style="color:#ef4444; margin-top: 2px;">OUT: ${retStr}</div>`;
                    }
                }
                const accStr = e.accountNo ? `(${e.accountNo})` : '';

                tr.innerHTML = `
                    <td colspan="2">
                        <div style="font-weight: 600;">${e.partyName}${accStr}</div>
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
                const accStr = e.accountNo ? `(${e.accountNo})` : '';

                tr.innerHTML = `
                    <td colspan="2">
                        <div style="font-weight: 600;">${e.partyName}${accStr}</div>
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

        const exchanges = dayData.entries.filter(e => e.type === 'exchange');
        if (exchanges.length > 0) {
            renderTransactionHeader(`🔄 Denomination Exchanges`, 'var(--accent)');
            exchanges.forEach(e => {
                const tr = document.createElement('tr');
                const recStr = denominations.filter(k => e.recCounts[k]).map(k => `${denomValues[k]}x${e.recCounts[k]}`).join(',');
                const payStr = denominations.filter(k => e.payCounts[k]).map(k => `${denomValues[k]}x${e.payCounts[k]}`).join(',');

                tr.innerHTML = `
                    <td colspan="2">
                        <div style="font-weight: 600;">Denomination Exchange</div>
                        <div style="font-size: 0.72rem; margin-top: 4px;">
                            <span style="color:#10b981;">+ REC: ${recStr}</span><br>
                            <span style="color:#ef4444;">- PAY: ${payStr}</span>
                        </div>
                    </td>
                    <td colspan="3"><span class="badge" style="background: rgba(99, 102, 241, 0.1); color: var(--accent); border: 1px solid rgba(99, 102, 241, 0.2);">EXCH</span></td>
                    <td style="font-weight: 700; color: var(--text-secondary)">₹${e.total.toLocaleString()}</td>
                    <td class="actions-cell">
                        <button class="btn-icon delete" onclick="deleteEntry('${date}', ${e.id})" title="Delete"><ion-icon name="trash-outline"></ion-icon></button>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }

        if (receipts.length === 0 && payments.length === 0 && exchanges.length === 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="7" style="text-align:center; color: var(--text-secondary); padding: 20px;">No transactions recorded for this day.</td>`;
            tbody.appendChild(tr);
        }

        const closeTot = document.getElementById('closing-total-amt');
        if (closeTot) closeTot.textContent = `₹${totalClosingAmt.toLocaleString()}`;
    }

    function renderExchangeTable() {
        const recContainer = document.getElementById('exchange-rec-table');
        const payContainer = document.getElementById('exchange-pay-table');
        if (!recContainer || !payContainer) return;

        const createTable = (side) => {
            let html = `<table class="denom-table">
                <thead><tr><th>Denom</th><th>Qty</th><th>Amount</th></tr></thead>
                <tbody>`;

            // Notes
            html += `<tr class="section-row"><td colspan="3">Notes</td></tr>`;
            noteDenoms.forEach(k => {
                const val = k === '20c' || k === '10c' || k === '5c' ? k.replace('c', '') : k;
                html += `<tr>
                    <td>${val}</td>
                    <td><input type="number" class="form-control denom-input" data-side="${side}" data-key="${k}" min="0" value="0" oninput="calculateExchangeTotals()"></td>
                    <td class="amt" id="ex-${side}-${k}-amt">₹0</td>
                </tr>`;
            });

            // Coins
            html += `<tr class="section-row"><td colspan="3">Coins</td></tr>`;
            coinDenoms.forEach(k => {
                const val = k === '20c' || k === '10c' || k === '5c' ? k.replace('c', '') : k;
                html += `<tr>
                    <td>${val}</td>
                    <td><input type="number" class="form-control denom-input" data-side="${side}" data-key="${k}" min="0" value="0" oninput="calculateExchangeTotals()"></td>
                    <td class="amt" id="ex-${side}-${k}-amt">₹0</td>
                </tr>`;
            });

            html += `</tbody></table>`;
            return html;
        };

        recContainer.innerHTML = createTable('rec');
        payContainer.innerHTML = createTable('pay');

        // Add focus/blur/keydown listeners
        document.querySelectorAll('.denom-input').forEach(input => {
            input.addEventListener('focus', function () { if (this.value === '0') this.value = ''; });
            input.addEventListener('blur', function () { if (this.value === '') this.value = '0'; });
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const side = this.dataset.side;
                    const inputs = Array.from(document.querySelectorAll(`.denom-input[data-side="${side}"]`));
                    const index = inputs.indexOf(this);
                    if (index > -1 && index < inputs.length - 1) {
                        inputs[index + 1].focus();
                    } else if (index === inputs.length - 1) {
                        this.blur();
                    }
                }
            });
        });
    }

    window.calculateExchangeTotals = () => {
        const sides = ['rec', 'pay'];
        let totals = { rec: 0, pay: 0 };

        sides.forEach(side => {
            const inputs = document.querySelectorAll(`.denom-input[data-side="${side}"]`);
            inputs.forEach(input => {
                const key = input.dataset.key;
                const qty = parseInt(input.value) || 0;
                const amt = qty * denomValues[key];
                totals[side] += amt;
                const amtEl = document.getElementById(`ex-${side}-${key}-amt`);
                if (amtEl) amtEl.textContent = `₹${amt.toLocaleString()}`;
            });
            const totEl = document.getElementById(`exchange-${side}-total`);
            if (totEl) totEl.textContent = `₹${totals[side].toLocaleString()}`;
        });

        const saveBtn = document.getElementById('save-exchange-btn');
        const statusMsg = document.getElementById('exchange-status-msg');

        if (totals.rec === totals.pay && totals.rec > 0) {
            saveBtn.disabled = false;
            statusMsg.style.display = 'block';
            statusMsg.style.background = 'rgba(16, 185, 129, 0.1)';
            statusMsg.style.color = '#10b981';
            statusMsg.textContent = '✓ Totals match! Ready to save.';
        } else {
            saveBtn.disabled = true;
            statusMsg.style.display = 'block';
            statusMsg.style.background = 'rgba(239, 68, 68, 0.1)';
            statusMsg.style.color = '#ef4444';
            statusMsg.textContent = totals.rec === 0 ? 'Enter denominations to exchange.' : 'Totals do not match.';
        }
    };

    window.saveExchange = () => {
        reloadCashData();
        const date = dateInput.value;
        const recCounts = {};
        const payCounts = {};

        denominations.forEach(k => {
            const recQty = parseInt(document.querySelector(`.denom-input[data-side="rec"][data-key="${k}"]`).value) || 0;
            const payQty = parseInt(document.querySelector(`.denom-input[data-side="pay"][data-key="${k}"]`).value) || 0;
            if (recQty > 0) recCounts[k] = recQty;
            if (payQty > 0) payCounts[k] = payQty;
        });

        const total = Object.keys(recCounts).reduce((sum, k) => sum + (recCounts[k] * denomValues[k]), 0);

        const entry = {
            id: Date.now(),
            type: 'exchange',
            partyName: 'Denomination Exchange',
            recCounts,
            payCounts,
            total,
            timestamp: new Date().toISOString()
        };

        if (!cashData[date]) cashData[date] = { opening: {}, entries: [] };
        cashData[date].entries.push(entry);

        persistData().then(() => {
            showToast('✓ Exchange Saved!');
            resetExchange();
            renderDashboard();
            updatePartySuggestions(); // Refresh suggestions
        });
    };

    window.resetExchange = () => {
        renderExchangeTable();
        calculateExchangeTotals();
    };

    window.editEntry = (date, id) => {
        const day = cashData[date];
        if (!day) return;
        const entry = day.entries.find(e => e.id === id);
        if (!entry) return;

        editingTransactionId = id;
        const prefix = entry.type === 'payment' ? 'pay' : 'rec';
        showView(entry.type === 'payment' ? 'payment-view' : 'receipt-view');

        document.getElementById(`${prefix}-party-name`).value = entry.partyName;
        // Restore account no if present
        const accNoEl = document.getElementById(`${prefix}-account-no`);
        if (accNoEl) accNoEl.value = entry.accountNo || '';
        renderEntryTable(`${prefix}-denom-table`, entry.counts, entry.returnCounts);
    };

    window.deleteEntry = (date, id) => {
        if (!confirm('Are you sure you want to delete this transaction?')) return;
        reloadCashData();
        const day = cashData[date];
        if (day) {
            day.entries = day.entries.filter(e => e.id !== id);
            persistData().then(() => {
                updatePartySuggestions(); // Refresh suggestions
                renderCurrentView();
            });
        }
    };

    // ─── DASHBOARD ─────────────────────────────────────────────────────
    function renderDashboard() {
        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const opCounts = getEffectiveOpening(date);
        const sourceDate = getOpeningSourceDate(date);

        // Opening total
        const openingTotal = denominations.reduce((s, k) => s + denomValues[k] * (opCounts[k] || 0), 0);

        // Update Dashboard Date Indicators
        const opDateEl = document.getElementById('dash-opening-date');
        if (opDateEl) {
            if (sourceDate) {
                const [y, m, d] = sourceDate.split('-');
                opDateEl.textContent = `(${d}/${m}/${y})`;
            } else {
                opDateEl.textContent = '';
            }
        }

        // Payment total and counts
        const payTotals = {};
        let paymentTotal = 0;
        (dayData.entries || []).forEach(e => {
            if (e.type === 'payment') {
                denominations.forEach(k => { payTotals[k] = (payTotals[k] || 0) + (e.counts[k] || 0); });
                paymentTotal += e.total;
            } else if (e.type === 'exchange') {
                denominations.forEach(k => { payTotals[k] = (payTotals[k] || 0) + (e.payCounts[k] || 0); });
                // We don't add exchange total to 'paymentTotal' as it's a swap, not an expense
            }
        });

        // Receipt total and counts
        const recTotals = {};
        let receiptTotal = 0;
        (dayData.entries || []).forEach(e => {
            if (e.type === 'receipt') {
                denominations.forEach(k => { recTotals[k] = (recTotals[k] || 0) + (e.counts[k] || 0); });
                receiptTotal += e.total;
            } else if (e.type === 'exchange') {
                denominations.forEach(k => { recTotals[k] = (recTotals[k] || 0) + (e.recCounts[k] || 0); });
                // We don't add exchange total to 'receiptTotal' as it's a swap, not an income
            }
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
                if (type === 'opening') {
                    qty = getEffectiveOpeningDenom(d.date, key);
                }
                if (type === 'payment') qty = d.payTotals[key] || 0;
                if (type === 'receipt') qty = d.recTotals[key] || 0;
                if (type === 'closing') {
                    qty = getDenomClosingBalance(d.date, key);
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
        
        // Handle Edit Button Footer
        const footer = document.getElementById('dash-denom-footer');
        if (footer) {
            footer.style.display = type === 'opening' ? 'block' : 'none';
        }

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
                const qty = getDenomClosingBalance(date, k);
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
        const topTotalElem = document.getElementById('closing-top-total');
        if (topTotalElem) topTotalElem.textContent = `₹${totalClosing.toLocaleString()}`;
    }

    // Split Transaction Breakdown
    function updatePartySuggestions() {
        const parties = new Set();
        Object.values(cashData).forEach(day => {
            if (!day || !day.entries) return;
            day.entries.forEach(e => {
                if (!e.partyName) return;
                const name = e.partyName.trim();
                const acc = e.accountNo ? `(${e.accountNo.trim()})` : '';
                parties.add(name + acc);
            });
        });
        const datalist = document.getElementById('party-suggestions');
        if (datalist) {
            datalist.innerHTML = Array.from(parties).sort().map(p => `<option value="${p}">`).join('');
        }
    }

    window.exportClosingCashPDF = () => {
        const date = dateInput.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        doc.setFontSize(16); doc.setTextColor(99, 102, 241);
        doc.text('Closing Cash Report', 14, 14);
        doc.setFontSize(10); doc.setTextColor(100);
        doc.text(`Date: ${Calculations.formatDate(date)}`, 14, 21);

        let totalClosingAmt = 0;
        const rows = [];

        const addBatch = (list, title) => {
            rows.push([{ content: title, colSpan: 3, styles: { fillColor: [240, 240, 240], fontStyle: 'bold' } }]);
            list.forEach(k => {
                const val = denomValues[k];
                const qty = getDenomClosingBalance(date, k);
                const amt = qty * val;

                rows.push([
                    val + (coinDenoms.includes(k) ? 'c' : ''),
                    qty.toString(),
                    `Rs. ${amt.toLocaleString()}`
                ]);
                totalClosingAmt += amt;
            });
        };

        addBatch(noteDenoms, 'Notes');
        addBatch(coinDenoms, 'Coins');

        doc.autoTable({
            head: [['Denomination', 'Closing Qty', 'Amount']],
            body: rows.concat([[
                { content: 'Final Closing Cash', colSpan: 2, styles: { fontStyle: 'bold', halign: 'right' } },
                { content: `Rs. ${totalClosingAmt.toLocaleString()}`, styles: { fontStyle: 'bold', textColor: [99, 102, 241] } }
            ]]),
            startY: 28,
            theme: 'striped',
            headStyles: { fillColor: [99, 102, 241] }
        });

        doc.save(`closing_cash_${date}.pdf`);
    };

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
                const acc = e.accountNo ? e.accountNo.trim() : '';
                const key = acc ? `${name}|${acc}` : name;

                if (!partySummary[key]) partySummary[key] = { name, acc, paid: 0, received: 0 };
                if (e.type === 'payment') partySummary[key].paid += e.total;
                else partySummary[key].received += e.total;
            });
        });

        // We can dynamically add our suggestions from the existing loop above
        // rather than doing it separately if we wanted, but to keep the functions
        // independent we'll modify `updatePartySuggestions` below instead.

        const sortedKeys = Object.keys(partySummary).sort((a, b) => {
            const nameA = partySummary[a].name.toLowerCase();
            const nameB = partySummary[b].name.toLowerCase();
            if (nameA !== nameB) return nameA.localeCompare(nameB);
            return (partySummary[a].acc || '').localeCompare(partySummary[b].acc || '');
        });

        sortedKeys.forEach(key => {
            const data = partySummary[key];
            // Apply filter
            if (ledgerFilter === 'payment' && data.paid === 0) return;
            if (ledgerFilter === 'receipt' && data.received === 0) return;

            const net = data.received - data.paid;
            const accHtml = data.acc ? `(${data.acc})` : '';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${data.name}${accHtml}</strong></td>
                <td style="color: #ef4444;">${ledgerFilter === 'receipt' ? '--' : '₹' + data.paid.toLocaleString()}</td>
                <td style="color: #10b981;">${ledgerFilter === 'payment' ? '--' : '₹' + data.received.toLocaleString()}</td>
                <td style="font-weight: bold; color: ${net >= 0 ? '#10b981' : '#ef4444'}">₹${net.toLocaleString()}</td>
                <td style="text-align: right;">
                    <button class="btn btn-secondary btn-sm" onclick="viewPartyLedger('${data.name.replace(/'/g, "\\'")}', '${data.acc ? data.acc.replace(/'/g, "\\'") : ''}')">View Details</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    window.viewPartyLedger = (name, acc = '') => {
        showView('single-party-ledger-view');
        // Set the search field. If account exists, we could display it, but Single Party currently filters just by name.
        // For accurate filtering by both name and account, we might need a combined search string or separate inputs.
        // As a simple fix, let's keep the name in the search box but allow rendering to filter properly if we wanted.
        const searchVal = acc ? `${name}(${acc})` : name;
        document.getElementById('ledger-party-search').value = searchVal;
        currentLedgerParty = name;
        currentLedgerAccount = acc;
        renderSinglePartyLedger();
    };

    let currentLedgerParty = '';
    let currentLedgerAccount = '';

    window.renderSinglePartyLedger = () => {
        const searchInputRaw = document.getElementById('ledger-party-search').value.trim();
        if (!searchInputRaw) return alert('Enter Party Name.');

        let searchName = searchInputRaw;
        let searchAcc = '';

        // Extract Account No if present in the format "Party Name(12345)"
        const accMatch = searchInputRaw.match(/(.+?)\s*\((.+?)\)$/i);
        if (accMatch) {
            searchName = accMatch[1].trim();
            searchAcc = accMatch[2].trim();
        } else if (currentLedgerParty && searchInputRaw.toLowerCase() === currentLedgerParty.toLowerCase()) {
            // Keep the previous account filter if the user just clicked "View Details" again without modifying the name
            searchAcc = currentLedgerAccount;
        }

        searchName = searchName.replace(/\b\w/g, c => c.toUpperCase());
        currentLedgerParty = searchName;
        currentLedgerAccount = searchAcc;

        const tbody = document.querySelector('#single-party-ledger-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const transactions = [];
        Object.keys(cashData).forEach(date => {
            cashData[date].entries.forEach(e => {
                const nameMatch = e.partyName.trim().toLowerCase() === searchName.toLowerCase();
                const currentAccMatch = !currentLedgerAccount || (e.accountNo || '').trim().toLowerCase() === currentLedgerAccount.toLowerCase();

                if (nameMatch && currentAccMatch) {
                    transactions.push({
                        id: e.id,
                        date: date,
                        type: e.type,
                        total: e.total,
                        counts: e.counts,
                        returnCounts: e.returnCounts,
                        accountNo: e.accountNo,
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
                const renderChips = (counts) => denominations
                    .filter(k => (counts[k] || 0) > 0)
                    .map(k => {
                        const val = denomValues[k];
                        const label = coinDenoms.includes(k) ? `${val}c` : val;
                        return `<span class="denom-chip">${label}x${counts[k]}</span>`;
                    })
                    .join(' ');
                
                denomBreakdown = renderChips(t.counts);
                if (t.returnCounts) {
                    const retBreakdown = renderChips(t.returnCounts);
                    if (retBreakdown) {
                        denomBreakdown = `<div style="margin-bottom:3px;"><span style="color:#10b981;font-size:0.75rem;">IN:</span> ${denomBreakdown}</div><div><span style="color:#ef4444;font-size:0.75rem;">OUT:</span> ${retBreakdown}</div>`;
                    }
                }
            }

            const accInfo = t.accountNo ? `(${t.accountNo})` : '';

            tr.innerHTML = `
                <td>${Calculations.formatDate(t.date)}</td>
                <td>${typeBadge}</td>
                <td>
                    <div style="font-weight: 600;">${currentLedgerParty}${accInfo}</div>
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

        const ledgerTitle = currentLedgerAccount ? `Ledger: ${searchName}(${currentLedgerAccount})` : `Ledger: ${searchName}`;
        document.getElementById('single-party-ledger-title').textContent = ledgerTitle;
        document.getElementById('single-party-ledger-container').style.display = 'block';
    };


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

    window.verifyAndResetAll = async () => {
        const input = document.getElementById('reset-verify-password').value;
        const saved = localStorage.getItem('app_password');
        const errorMsg = document.getElementById('reset-error-msg');
        
        if (saved && input !== saved) {
            errorMsg.textContent = 'Incorrect Master Password. Unauthorized.';
            errorMsg.style.display = 'block';
            setTimeout(() => errorMsg.style.display = 'none', 3000);
            return;
        }

        if (confirm('Are you ABSOLUTELY sure you want to permanently delete all data? This cannot be undone!')) {
            // Proceed to wipe data
            cashData = {};
            try {
                // Clear from local DB file if connected
                if (dbFileHandle) {
                    await persistData(); // This will save the empty cashData to DB and localStorage
                    
                    // Disconnect file system DB to fully reset state
                    dbFileHandle = null;
                    await idbStore.del('db_file_handle');
                } else {
                    localStorage.setItem(CASH_DATA_KEY, JSON.stringify({}));
                }
                
                alert('All data has been successfully wiped. The application will now reload.');
                location.reload();
            } catch (e) {
                console.error('Error wiping data:', e);
                alert('An error occurred while wiping data.');
            }
        }
    };

    // Database Setup UI Generation (called when navigating to settings)
    window.renderDatabaseSettingsArea = () => {
        const area = document.getElementById('database-setup-area');
        if (!area) return;

        if (dbFileHandle) {
            area.innerHTML = `
                <div style="border-top: 1px solid var(--border); padding-top: 15px; margin-top: 15px;">
                    <div style="display: flex; align-items: center; gap: 8px; color: #10b981; font-size: 0.85rem; font-weight: 600; margin-bottom: 8px;">
                        <ion-icon name="checkmark-circle"></ion-icon> Linked: ${dbFileHandle.name}
                    </div>
                    <button class="btn btn-secondary btn-sm" onclick="disconnectDB()" style="background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2); width: 100%; font-size: 0.75rem;">Disconnect File</button>
                </div>
            `;
        } else {
            area.innerHTML = `
                <div style="border-top: 1px solid var(--border); padding-top: 15px; margin-top: 15px; display: flex; flex-direction: column; gap: 8px;">
                    <button class="btn btn-secondary btn-sm" onclick="promptConnectDB()" style="font-size: 0.75rem;"><ion-icon name="link-outline"></ion-icon> Connect JSON Database</button>
                    <button class="btn btn-secondary btn-sm" onclick="promptCreateDB()" style="font-size: 0.75rem; border-style: dashed;"><ion-icon name="add-circle-outline"></ion-icon> Create New JSON DB</button>
                </div>
            `;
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
            reader.onload = async (event) => {
                try {
                    const data = JSON.parse(event.target.result);
                    if (data.cash_denominations) {
                        cashData = data.cash_denominations;
                        await persistData();
                        alert('Restored!');
                        location.reload();
                    }
                } catch (e) { alert('Error!'); }
            };
            reader.readAsText(file);
        };
    }

    // Hook into render setup for settings view
    const originalShowView = window.showView;
    window.showView = (viewId) => {
        originalShowView(viewId);
        if (viewId === 'settings-view') {
            if (window.renderDatabaseSettingsArea) window.renderDatabaseSettingsArea();
        }
    };

    // ─── DATE REPORT ────────────────────────────────────────────────────
    function initDateReportView() {
        const picker = document.getElementById('date-report-picker');
        if (picker && dateInput && !picker.value) {
            picker.value = dateInput.value;
        }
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
        const exchanges = dayData.entries.filter(e => e.type === 'exchange');
        const recTotal = receipts.reduce((s, e) => s + e.total, 0);
        const payTotal = payments.reduce((s, e) => s + e.total, 0);
        const hasAny = receipts.length > 0 || payments.length > 0 || exchanges.length > 0;

        document.getElementById('date-report-empty').style.display = hasAny ? 'none' : 'block';
        const totalsEl = document.getElementById('date-report-totals');
        totalsEl.style.display = hasAny ? 'block' : 'none';
        document.getElementById('date-report-rec-total').textContent = '₹' + recTotal.toLocaleString();
        document.getElementById('date-report-pay-total').textContent = '₹' + payTotal.toLocaleString();

        const buildDenomStr = (e) => {
            let str = denominations
                .filter(k => (e.counts && e.counts[k] > 0))
                .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`)
                .join(',');
            if (e.returnCounts) {
                const retStr = denominations
                    .filter(k => (e.returnCounts[k] || 0) > 0)
                    .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.returnCounts[k]}`)
                    .join(',');
                if (retStr) str = `<div style="color:#10b981;">IN: ${str}</div><div style="color:#ef4444; margin-top:2px;">OUT: ${retStr}</div>`;
            }
            return str || '--';
        };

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
                <td style="color:var(--text-secondary);">${e.accountNo || '--'}</td>
                <td style="font-size:0.82rem; color:var(--text-secondary);">${buildDenomStr(e)}</td>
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
                <td style="color:var(--text-secondary);">${e.accountNo || '--'}</td>
                <td style="font-size:0.82rem; color:var(--text-secondary);">${buildDenomStr({counts: e.counts})}</td>
                <td style="font-weight:700; color:#ef4444;">₹${e.total.toLocaleString()}</td>
            `;
            payTbody.appendChild(tr);
        });
        document.getElementById('date-report-pay-subtotal').textContent = '₹' + payTotal.toLocaleString();

        // Exchanges
        const exSection = document.getElementById('date-report-ex-section');
        const exTbody = document.querySelector('#date-report-ex-table tbody');
        if (exSection && exTbody) {
            exSection.style.display = exchanges.length > 0 ? 'block' : 'none';
            exTbody.innerHTML = '';
            exchanges.forEach((e, i) => {
                const tr = document.createElement('tr');
                const recStr = denominations.filter(k => e.recCounts[k]).map(k => `${denomValues[k]}x${e.recCounts[k]}`).join(',');
                const payStr = denominations.filter(k => e.payCounts[k]).map(k => `${denomValues[k]}x${e.payCounts[k]}`).join(',');
                tr.innerHTML = `
                    <td style="color:var(--text-secondary);">${i + 1}</td>
                    <td style="font-weight:600;">Denomination Exchange</td>
                    <td style="font-size:0.82rem; color:var(--text-secondary);">
                        <span style="color:#10b981;">+ IN: ${recStr}</span><br>
                        <span style="color:#ef4444;">- OUT: ${payStr}</span>
                    </td>
                    <td style="font-weight:700; color:var(--text-secondary);">₹${e.total.toLocaleString()}</td>
                `;
                exTbody.appendChild(tr);
            });
        }
    };

    window.exportDateReportPDF = () => {
        const picker = document.getElementById('date-report-picker');
        if (!picker || !picker.value) { showToast('Select a date first!', '#ef4444'); return; }
        const date = picker.value;
        const dayData = cashData[date] || { opening: {}, entries: [] };
        const receipts = dayData.entries.filter(e => e.type === 'receipt');
        const payments = dayData.entries.filter(e => e.type === 'payment');
        const exchanges = dayData.entries.filter(e => e.type === 'exchange');
        const recTotal = receipts.reduce((s, e) => s + e.total, 0);
        const payTotal = payments.reduce((s, e) => s + e.total, 0);

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const pageW = doc.internal.pageSize.getWidth();

        // Header band
        doc.setFillColor(99, 102, 241);
        doc.rect(0, 0, pageW, 28, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18); doc.setFont(undefined, 'bold');
        doc.text('Receipt & Payment Report', pageW / 2, 12, { align: 'center' });
        doc.setFontSize(11); doc.setFont(undefined, 'normal');
        doc.text(`Date: ${Calculations.formatDate(date)}`, pageW / 2, 22, { align: 'center' });

        let curY = 36;

        // Summary boxes
        doc.setDrawColor(16, 185, 129); doc.setLineWidth(0.5);
        doc.roundedRect(14, curY, (pageW - 32) / 2, 16, 2, 2, 'S');
        doc.setTextColor(16, 185, 129); doc.setFont(undefined, 'bold'); doc.setFontSize(10);
        doc.text('Total Receipts (In)', 18, curY + 6);
        doc.setFontSize(12);
        doc.text('Rs. ' + recTotal.toLocaleString(), 18, curY + 13);

        const col2X = 14 + (pageW - 32) / 2 + 4;
        doc.setDrawColor(239, 68, 68);
        doc.roundedRect(col2X, curY, (pageW - 32) / 2, 16, 2, 2, 'S');
        doc.setTextColor(239, 68, 68); doc.setFontSize(10);
        doc.text('Total Payments (Out)', col2X + 4, curY + 6);
        doc.setFontSize(12);
        doc.text('Rs. ' + payTotal.toLocaleString(), col2X + 4, curY + 13);

        curY += 24;
        doc.setFont(undefined, 'normal');

        const buildDenomStrPDF = (e) => {
            let str = denominations
                .filter(k => (e.counts && e.counts[k] > 0))
                .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`)
                .join(',');
            if (e.returnCounts) {
                const retStr = denominations
                    .filter(k => (e.returnCounts[k] || 0) > 0)
                    .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.returnCounts[k]}`)
                    .join(',');
                if (retStr) str = `IN: ${str}\nOUT: ${retStr}`;
            }
            return str || '--';
        };

        if (receipts.length > 0) {
            doc.setTextColor(16, 185, 129); doc.setFontSize(11); doc.setFont(undefined, 'bold');
            doc.text('Cash Receipts (In)', 14, curY + 5);
            doc.autoTable({
                head: [['#', 'Party Name', 'Acc No', 'Denomination Detail', 'Amount (Rs.)']],
                body: receipts.map((e, i) => [
                    i + 1, e.partyName, e.accountNo || '--', buildDenomStrPDF(e), e.total.toLocaleString()
                ]).concat([[
                    { content: '', colSpan: 3 },
                    { content: 'Sub-Total', styles: { fontStyle: 'bold', textColor: [16, 185, 129] } },
                    { content: 'Rs. ' + recTotal.toLocaleString(), styles: { fontStyle: 'bold', textColor: [16, 185, 129] } }
                ]]),
                startY: curY + 8, theme: 'striped',
                headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] },
                columnStyles: { 3: { cellWidth: 70 } },
                margin: { left: 14, right: 14 }
            });
            curY = doc.lastAutoTable.finalY + 10;
        }

        if (payments.length > 0) {
            doc.setTextColor(239, 68, 68); doc.setFontSize(11); doc.setFont(undefined, 'bold');
            doc.text('Cash Payments (Out)', 14, curY + 5);
            doc.autoTable({
                head: [['#', 'Party Name', 'Acc No', 'Denomination Detail', 'Amount (Rs.)']],
                body: payments.map((e, i) => [
                    i + 1, e.partyName, e.accountNo || '--', buildDenomStrPDF({counts: e.counts}), e.total.toLocaleString()
                ]).concat([[
                    { content: '', colSpan: 3 },
                    { content: 'Sub-Total', styles: { fontStyle: 'bold', textColor: [239, 68, 68] } },
                    { content: 'Rs. ' + payTotal.toLocaleString(), styles: { fontStyle: 'bold', textColor: [239, 68, 68] } }
                ]]),
                startY: curY + 8, theme: 'striped',
                headStyles: { fillColor: [239, 68, 68], textColor: [255, 255, 255] },
                columnStyles: { 3: { cellWidth: 70 } },
                margin: { left: 14, right: 14 }
            });
            curY = doc.lastAutoTable.finalY + 10;
        }

        if (exchanges.length > 0) {
            doc.setTextColor(99, 102, 241); doc.setFontSize(11); doc.setFont(undefined, 'bold');
            doc.text('Denomination Exchanges', 14, curY + 5);
            doc.autoTable({
                head: [['#', 'Details', 'Denomination Breakdown', 'Amount (Rs.)']],
                body: exchanges.map((e, i) => {
                    const recStr = denominations.filter(k => e.recCounts[k]).map(k => `${denomValues[k]}x${e.recCounts[k]}`).join(',');
                    const payStr = denominations.filter(k => e.payCounts[k]).map(k => `${denomValues[k]}x${e.payCounts[k]}`).join(',');
                    return [
                        i + 1,
                        'Exchange Transaction',
                        `RECEIVED: ${recStr}\nPAID: ${payStr}`,
                        e.total.toLocaleString()
                    ];
                }),
                startY: curY + 8, theme: 'striped',
                headStyles: { fillColor: [99, 102, 241], textColor: [255, 255, 255] },
                columnStyles: { 2: { cellWidth: 70 } },
                margin: { left: 14, right: 14 }
            });
            curY = doc.lastAutoTable.finalY + 10;
        }

        if (receipts.length === 0 && payments.length === 0) {
            doc.setTextColor(150); doc.setFontSize(11); doc.setFont(undefined, 'normal');
            doc.text('No transactions found for this date.', pageW / 2, curY + 10, { align: 'center' });
        }

        // Footer
        doc.setFontSize(8); doc.setTextColor(170);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, pageW / 2,
            doc.internal.pageSize.getHeight() - 8, { align: 'center' });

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

        const receipts = dayData.entries.filter(e => e.type === 'receipt');
        const payments = dayData.entries.filter(e => e.type === 'payment');

        if (receipts.length > 0) {
            const recTotal = receipts.reduce((sum, e) => sum + e.total, 0);
            rows.push([{ content: `Cash Received (In) — Sub-total: Rs. ${recTotal.toLocaleString()}`, colSpan: 6, styles: { fillColor: [220, 245, 230], textColor: [16, 185, 129], fontStyle: 'bold' } }]);
            receipts.forEach(e => {
                const detailStr = denominations.filter(k => e.counts[k] && e.counts[k] > 0).map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`).join(',');
                const accStr = e.accountNo ? `(${e.accountNo})` : '';
                rows.push([
                    { content: `${e.partyName}${accStr}\n${detailStr || 'No denom detail'}`, colSpan: 2 },
                    { content: 'IN', colSpan: 3, styles: { halign: 'center', textColor: [16, 185, 129], fontStyle: 'bold' } },
                    `Rs. ${e.total.toLocaleString()}`
                ]);
            });
        }

        if (payments.length > 0) {
            const payTotal = payments.reduce((sum, e) => sum + e.total, 0);
            rows.push([{ content: `Cash Payments (Out) — Sub-total: Rs. ${payTotal.toLocaleString()}`, colSpan: 6, styles: { fillColor: [250, 220, 220], textColor: [239, 68, 68], fontStyle: 'bold' } }]);
            payments.forEach(e => {
                const detailStr = denominations.filter(k => e.counts[k] && e.counts[k] > 0).map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`).join(',');
                const accStr = e.accountNo ? `(${e.accountNo})` : '';
                rows.push([
                    { content: `${e.partyName}${accStr}\n${detailStr || 'No denom detail'}`, colSpan: 2 },
                    { content: 'OUT', colSpan: 3, styles: { halign: 'center', textColor: [239, 68, 68], fontStyle: 'bold' } },
                    `Rs. ${e.total.toLocaleString()}`
                ]);
            });
        }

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
                const acc = e.accountNo ? e.accountNo.trim() : '';
                const key = acc ? `${name}|${acc}` : name;

                if (!partySummary[key]) partySummary[key] = { name, acc, rows: [] };
                partySummary[key].rows.push({ date, type: e.type, total: e.total });
            });
        });

        const sortedKeys = Object.keys(partySummary).sort((a, b) => {
            const nameA = partySummary[a].name.toLowerCase();
            const nameB = partySummary[b].name.toLowerCase();
            if (nameA !== nameB) return nameA.localeCompare(nameB);
            return (partySummary[a].acc || '').localeCompare(partySummary[b].acc || '');
        });

        let startY = 28;
        sortedKeys.forEach(key => {
            const group = partySummary[key];
            const rows = group.rows;
            if (ledgerFilter === 'payment' && !rows.some(r => r.type === 'payment')) return;
            if (ledgerFilter === 'receipt' && !rows.some(r => r.type === 'receipt')) return;

            const totalPaid = rows.filter(r => r.type === 'payment').reduce((s, r) => s + r.total, 0);
            const totalRec = rows.filter(r => r.type === 'receipt').reduce((s, r) => s + r.total, 0);

            doc.setFontSize(11); doc.setTextColor(60, 60, 60);
            const accSuffix = group.acc ? `(${group.acc})` : '';
            doc.text(`Party: ${group.name}${accSuffix}`, 14, startY + 5);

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
                const acc = e.accountNo ? e.accountNo.trim() : '';
                const key = acc ? `${name}|${acc}` : name;

                if (!partySummary[key]) partySummary[key] = { name, acc, rows: [] };
                partySummary[key].rows.push({ date, type: e.type, total: e.total });
            });
        });

        const sortedKeys = Object.keys(partySummary).sort((a, b) => {
            const nameA = partySummary[a].name.toLowerCase();
            const nameB = partySummary[b].name.toLowerCase();
            if (nameA !== nameB) return nameA.localeCompare(nameB);
            return (partySummary[a].acc || '').localeCompare(partySummary[b].acc || '');
        });

        // One sheet with all parties
        const rows = [['Party Name', 'Account No', 'Date', 'Type', 'Amount']];
        sortedKeys.forEach(key => {
            const group = partySummary[key];
            const txns = group.rows;
            if (ledgerFilter === 'payment' && !txns.some(r => r.type === 'payment')) return;
            if (ledgerFilter === 'receipt' && !txns.some(r => r.type === 'receipt')) return;
            txns.forEach(r => {
                if (ledgerFilter !== 'all' && r.type !== ledgerFilter) return;
                rows.push([group.name + (group.acc ? `(${group.acc})` : ''), group.acc || '--', Calculations.formatDate(r.date), r.type === 'payment' ? 'Payment Out' : 'Receipt In', r.total]);
            });
            const paid = txns.filter(r => r.type === 'payment').reduce((s, r) => s + r.total, 0);
            const rec = txns.filter(r => r.type === 'receipt').reduce((s, r) => s + r.total, 0);
            rows.push([group.name + ' TOTAL', '', '', 'Paid: ' + paid + ' | Rec: ' + rec, paid - rec]);
            rows.push([]);
        });

        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 14 }, { wch: 16 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, 'All Party Ledger');
        XLSX.writeFile(wb, `all_party_ledger_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    // ─── EXPORT: Single Party Ledger ───────────────────────────────────
    window.exportSinglePartyPDF = () => {
        const partyName = currentLedgerParty || document.getElementById('ledger-party-search').value.trim();
        if (!partyName) return showToast('Select a party first!', '#ef4444');
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        const accInfo = currentLedgerAccount ? `(${currentLedgerAccount})` : '';

        doc.setFontSize(16); doc.setTextColor(99, 102, 241);
        doc.text(`Party Ledger: ${partyName}${accInfo}`, 14, 14);
        doc.setFontSize(10); doc.setTextColor(100);
        doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, 14, 21);

        const rows = [];
        let totalPaid = 0, totalRec = 0;
        Object.keys(cashData).sort().forEach(date => {
            (cashData[date].entries || []).forEach(e => {
                if (e.partyName.trim().toLowerCase() !== partyName.toLowerCase()) return;
                if (currentLedgerAccount && (e.accountNo || '').trim().toLowerCase() !== currentLedgerAccount.toLowerCase()) return;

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

        const rows = [['Party', 'Account No', 'Date', 'Type', 'Denominations', 'Amount']];
        let totalPaid = 0, totalRec = 0;
        Object.keys(cashData).sort().forEach(date => {
            (cashData[date].entries || []).forEach(e => {
                if (e.partyName.trim().toLowerCase() !== partyName.toLowerCase()) return;
                if (currentLedgerAccount && (e.accountNo || '').trim().toLowerCase() !== currentLedgerAccount.toLowerCase()) return;

                const denomStr = denominations
                    .filter(k => (e.counts[k] || 0) > 0)
                    .map(k => `${denomValues[k]}${coinDenoms.includes(k) ? 'c' : ''}x${e.counts[k]}`)
                    .join(',');
                rows.push([partyName + (e.accountNo ? `(${e.accountNo})` : ''), e.accountNo || '--', Calculations.formatDate(date), e.type === 'payment' ? 'Payment Out' : 'Receipt In', denomStr, e.total]);
                if (e.type === 'payment') totalPaid += e.total;
                else totalRec += e.total;
            });
        });
        rows.push([]);
        rows.push(['Total Paid', '', totalPaid, 'Total Received', totalRec, 'Net', totalRec - totalPaid]);

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 20 }, { wch: 15 }, { wch: 14 }, { wch: 16 }, { wch: 40 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(wb, ws, partyName.substring(0, 31));
        XLSX.writeFile(wb, `ledger_${partyName.replace(/\s/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    // Initialize
    checkAppSecurity();
});
