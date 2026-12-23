/* ============================================
   CheckStock Pro — Application Logic
   Incremental Import + Note System
   ============================================ */

// =============================================
// --- Constants ---
// =============================================
const STORAGE_KEYS = {
    KNOWN_CODES: 'checkstock_known_codes',
    IMPORT_HISTORY: 'checkstock_import_history',
    LAST_FILE: 'checkstock_last_file'
};

const NOTE_STATUS = {
    UNNOTED: 'unnoted',
    NOTED_MISSING: 'noted-missing',
    SUSPECTED: 'suspected'
};

const NOTE_CYCLE = [NOTE_STATUS.UNNOTED, NOTE_STATUS.NOTED_MISSING, NOTE_STATUS.SUSPECTED];

const NOTE_ICONS = {
    [NOTE_STATUS.UNNOTED]: '⬜',
    [NOTE_STATUS.NOTED_MISSING]: '🔴',
    [NOTE_STATUS.SUSPECTED]: '🟡'
};

const NOTE_LABELS = {
    [NOTE_STATUS.UNNOTED]: 'Chưa note',
    [NOTE_STATUS.NOTED_MISSING]: 'Thiếu — Đã note',
    [NOTE_STATUS.SUSPECTED]: 'Nghi ngờ'
};

// =============================================
// --- State ---
// =============================================
let rawData = [];
let processedData = [];
let currentFilter = 'all';
let currentSearch = '';
let currentSort = { key: 'diff', dir: 'asc' };
let threshold = 100;

// Persistent state
let knownCodes = {};    // { material: { noteStatus, noteText, name, lastOrderQty, lastStockQty, unit, firstSeen, lastSeen } }
let importHistory = []; // [ { filename, timestamp, totalCodes, newCodes, changedCodes, missingCodes } ]
let lastImportDiff = null; // holds the diff from the most recent import
let nm2Data = {}; // { material: qty }

// Currently editing note
let editingNoteMaterial = null;

// =============================================
// --- DOM Elements ---
// =============================================
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const btnUploadNM2 = document.getElementById('btnUploadNM2');
const nm2FileInput = document.getElementById('nm2FileInput');
const uploadSection = document.getElementById('uploadSection');
const mainContent = document.getElementById('mainContent');
const thresholdInput = document.getElementById('thresholdInput');
const searchInput = document.getElementById('searchInput');
const tableBody = document.getElementById('tableBody');
const emptyState = document.getElementById('emptyState');
const btnExport = document.getElementById('btnExport');
const btnChangeFile = document.getElementById('btnChangeFile');
const fileNameEl = document.getElementById('fileName');
const importCountBadge = document.getElementById('importCountBadge');

// Import Summary
const importSummary = document.getElementById('importSummary');
const btnDismissSummary = document.getElementById('btnDismissSummary');

// Note Modal
const noteModal = document.getElementById('noteModal');
const noteModalCode = document.getElementById('noteModalCode');
const noteModalName = document.getElementById('noteModalName');
const noteTextarea = document.getElementById('noteTextarea');
const btnNoteSave = document.getElementById('btnNoteSave');
const btnNoteCancel = document.getElementById('btnNoteCancel');
const btnNoteClose = document.getElementById('btnNoteClose');

// Notes Panel
const notesPanel = document.getElementById('notesPanel');
const notesPanelOverlay = document.getElementById('notesPanelOverlay');
const btnNotesPanel = document.getElementById('btnNotesPanel');
const btnClosePanel = document.getElementById('btnClosePanel');
const btnExportNotes = document.getElementById('btnExportNotes');
const btnClearHistory = document.getElementById('btnClearHistory');
const notesCountEl = document.getElementById('notesCount');

// Saved Data Indicator
const savedDataIndicator = document.getElementById('savedDataIndicator');
const savedCodeCount = document.getElementById('savedCodeCount');
const btnClearSaved = document.getElementById('btnClearSaved');
const btnRestoreLast = document.getElementById('btnRestoreLast');
const savedLastFile = document.getElementById('savedLastFile');

// =============================================
// --- Init ---
// =============================================
function init() {
    loadFromStorage();
    setupDragDrop();
    setupFileInput();
    setupThreshold();
    setupSearch();
    setupFilters();
    setupSort();
    setupExport();
    setupChangeFile();
    setupNoteModal();
    setupNotesPanel();
    setupImportSummary();
    setupNM2Upload();
    setupRestoreLast();
    updateSavedDataIndicator();
    updateNotesCount();
}

// =============================================
// --- localStorage Persistence ---
// =============================================
function loadFromStorage() {
    try {
        const codesRaw = localStorage.getItem(STORAGE_KEYS.KNOWN_CODES);
        if (codesRaw) {
            knownCodes = JSON.parse(codesRaw);
        }
        const historyRaw = localStorage.getItem(STORAGE_KEYS.IMPORT_HISTORY);
        if (historyRaw) {
            importHistory = JSON.parse(historyRaw);
        }
    } catch (err) {
        console.warn('Failed to load from localStorage:', err);
        knownCodes = {};
        importHistory = [];
    }
}

function saveToStorage() {
    try {
        localStorage.setItem(STORAGE_KEYS.KNOWN_CODES, JSON.stringify(knownCodes));
        localStorage.setItem(STORAGE_KEYS.IMPORT_HISTORY, JSON.stringify(importHistory));
    } catch (err) {
        console.warn('Failed to save to localStorage:', err);
    }
}

function clearAllStorage() {
    if (!confirm('Bạn có chắc muốn xóa toàn bộ lịch sử và ghi chú?\n\nThao tác này không thể hoàn tác.')) return;
    knownCodes = {};
    importHistory = [];
    lastImportDiff = null;
    localStorage.removeItem(STORAGE_KEYS.KNOWN_CODES);
    localStorage.removeItem(STORAGE_KEYS.IMPORT_HISTORY);
    localStorage.removeItem(STORAGE_KEYS.LAST_FILE);
    updateSavedDataIndicator();
    updateNotesCount();
    if (!mainContent.classList.contains('hidden')) {
        processData();
    }
    showToast('Đã xóa toàn bộ lịch sử và ghi chú', 'info');
}

function updateSavedDataIndicator() {
    const count = Object.keys(knownCodes).length;
    if (count > 0) {
        savedCodeCount.textContent = count;
        savedDataIndicator.classList.remove('hidden');
    } else {
        savedDataIndicator.classList.add('hidden');
    }

    const lastFile = loadLastFile();
    if (lastFile) {
        const timeStr = new Date(lastFile.timestamp).toLocaleString('vi-VN', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
        savedLastFile.textContent = `Lần gần nhất: ${lastFile.filename} — ${timeStr}`;
        btnRestoreLast.textContent = 'Mở lại danh sách lần trước';
        btnRestoreLast.classList.remove('hidden');
    } else if (count > 0) {
        // Data imported before the file itself was saved: rebuild from saved codes
        savedLastFile.textContent = '';
        btnRestoreLast.textContent = 'Xem các mã đã lưu';
        btnRestoreLast.classList.remove('hidden');
    } else {
        savedLastFile.textContent = '';
        btnRestoreLast.classList.add('hidden');
    }
}

// =============================================
// --- Last File (re-open previous list) ---
// =============================================
function saveLastFile(filename, rows) {
    try {
        localStorage.setItem(STORAGE_KEYS.LAST_FILE, JSON.stringify({
            filename,
            timestamp: new Date().toISOString(),
            rows
        }));
        return true;
    } catch (err) {
        console.warn('Failed to save last file:', err);
        localStorage.removeItem(STORAGE_KEYS.LAST_FILE);
        return false;
    }
}

function loadLastFile() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.LAST_FILE);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.rows)) return null;
        return data;
    } catch (err) {
        console.warn('Failed to load last file:', err);
        return null;
    }
}

// Rows in the same shape as an imported sheet, from each code's last saved values
function buildRowsFromKnownCodes() {
    return Object.entries(knownCodes).map(([material, c]) => ({
        'Material': material,
        'Material Name': c.name || '',
        'Order Qty.': c.lastOrderQty || 0,
        'Stock Qty.': c.lastStockQty || 0,
        'Unit': c.unit || ''
    }));
}

function setupRestoreLast() {
    btnRestoreLast.addEventListener('click', () => {
        const lastFile = loadLastFile();
        let label;
        if (lastFile) {
            rawData = lastFile.rows;
            label = lastFile.filename;
        } else if (Object.keys(knownCodes).length > 0) {
            rawData = buildRowsFromKnownCodes();
            label = 'Các mã đã lưu';
        } else {
            showToast('Không tìm thấy dữ liệu lần trước', 'error');
            updateSavedDataIndicator();
            return;
        }

        fileNameEl.textContent = label;
        importSummary.classList.add('hidden');

        // Re-open only: not counted as a new import
        processData();
        importCountBadge.textContent = `Import #${importHistory.length}`;
        showMainContent();

        showToast(`Đã mở lại ${rawData.length} sản phẩm từ "${escapeHtml(label)}"`, 'success');
    });
}

function updateNotesCount() {
    const count = Object.values(knownCodes).filter(c => c.noteStatus && c.noteStatus !== NOTE_STATUS.UNNOTED).length;
    notesCountEl.textContent = count;
}

// =============================================
// --- Column Mapping (find columns by name, any position) ---
// =============================================
// Each field lists the header names it accepts. Matching ignores case, spaces,
// dots, dashes and Vietnamese accents, so "Order Qty.", "order qty" and
// "ORDER_QTY" are the same column. Add a name here to accept a new header.
const MAIN_COLUMNS = {
    material: { label: 'Material', required: true, aliases: ['Material', 'Material Code', 'Material Number', 'Mã vật tư', 'Mã SP', 'Mã sản phẩm', 'Mã hàng'] },
    name: { label: 'Material Name', aliases: ['Material Name', 'Material Description', 'Description', 'Tên sản phẩm', 'Tên vật tư', 'Tên hàng'] },
    orderQty: { label: 'Order Qty', required: true, aliases: ['Order Qty', 'Order Quantity', 'SL đặt', 'Số lượng đặt', 'Đặt hàng'] },
    focQty: { label: 'FOC Qty', aliases: ['FOC Qty', 'FOC Quantity', 'FOC', 'Hàng tặng'] },
    stockQty: { label: 'Stock Qty', required: true, aliases: ['Stock Qty', 'Stock Quantity', 'SL tồn', 'Tồn kho'] },
    unit: { label: 'Unit', multiple: true, aliases: ['Alternative Unit of Measure', 'Base Unit of Measure', 'Unit of Measure', 'Unit', 'UoM', 'Đơn vị', 'ĐVT'] }
};

const NM2_COLUMNS = {
    material: { label: 'Material', required: true, aliases: MAIN_COLUMNS.material.aliases },
    unrestricted: { label: 'Unrestricted', required: true, aliases: ['Unrestricted', 'Unrestricted Stock', 'Unrestricted Use', 'Tồn khả dụng'] }
};

const HEADER_SCAN_ROWS = 30;

// NM2 stock below this (KG) is highlighted in red
const NM2_LOW_STOCK_KG = 30; // header row may sit below title rows

function normalizeHeader(text) {
    return String(text ?? '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
}

// Numbers may arrive as text: "1,234", "1.234.567", "1.234,5", " 12 "
function parseNumber(value) {
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    let str = String(value ?? '').replace(/\s/g, '');
    if (!str) return 0;
    const lastDot = str.lastIndexOf('.');
    const lastComma = str.lastIndexOf(',');
    if (lastDot !== -1 && lastComma !== -1) {
        // Whichever comes last is the decimal separator
        str = lastComma > lastDot
            ? str.replace(/\./g, '').replace(',', '.')
            : str.replace(/,/g, '');
    } else if (lastComma !== -1) {
        str = /^-?\d{1,3}(,\d{3})+$/.test(str) ? str.replace(/,/g, '') : str.replace(',', '.');
    } else if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(str)) {
        str = str.replace(/\./g, '');
    }
    const num = parseFloat(str);
    return isFinite(num) ? num : 0;
}

// Map field -> column index (or list of indexes for `multiple` fields)
function matchColumns(headerRow, columns) {
    const normalized = headerRow.map(normalizeHeader);
    const found = {};
    Object.entries(columns).forEach(([field, def]) => {
        const aliasSet = new Set(def.aliases.map(normalizeHeader));
        const indexes = [];
        normalized.forEach((h, i) => { if (h && aliasSet.has(h)) indexes.push(i); });
        if (indexes.length) found[field] = def.multiple ? indexes : indexes[0];
    });
    const missing = Object.entries(columns)
        .filter(([field, def]) => def.required && found[field] === undefined)
        .map(([, def]) => def.label);
    return { found, missing };
}

// Find the sheet and header row holding all required columns
function locateTable(workbook, columns) {
    let best = null;
    for (const sheetName of workbook.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '', blankrows: false });
        const limit = Math.min(rows.length, HEADER_SCAN_ROWS);
        for (let r = 0; r < limit; r++) {
            const { found, missing } = matchColumns(rows[r], columns);
            if (missing.length === 0) {
                return { ok: true, rows, headerIndex: r, found };
            }
            const score = Object.keys(found).length;
            if (!best || score > best.score) {
                best = { score, missing, headers: rows[r].filter(h => String(h).trim() !== '') };
            }
        }
    }
    const allRequired = Object.values(columns).filter(d => d.required).map(d => d.label);
    return { ok: false, missing: best ? best.missing : allRequired, headers: best ? best.headers : [] };
}

function describeMissingColumns(result, extraHint = '') {
    const missing = result.missing.map(escapeHtml).join(', ');
    const headers = result.headers.slice(0, 12).map(h => escapeHtml(String(h))).join(', ');
    return `Thiếu cột: ${missing}.` + (headers ? ` Cột trong file: ${headers}.` : '') + extraHint;
}

// Read the main order/stock sheet into rows with fixed keys
function parseMainSheet(workbook) {
    const table = locateTable(workbook, MAIN_COLUMNS);
    if (!table.ok) {
        const looksLikeNM2 = locateTable(workbook, NM2_COLUMNS).ok;
        const hint = looksLikeNM2 ? ' File này giống file tồn kho NM2, hãy tải bằng nút "Kho NM2".' : '';
        return { ok: false, message: describeMissingColumns(table, hint) };
    }

    const { rows, headerIndex, found } = table;
    // Prefer the unit next to Stock Qty, then next to Order Qty, then any unit column
    const unitCols = found.unit || [];
    const unitOrder = [
        ...unitCols.filter(i => i === found.stockQty + 1),
        ...unitCols.filter(i => i === found.orderQty + 1),
        ...unitCols
    ];
    const cell = (row, idx) => (idx === undefined ? '' : row[idx]);

    const out = [];
    for (let r = headerIndex + 1; r < rows.length; r++) {
        const row = rows[r];
        const material = String(cell(row, found.material) ?? '').trim();
        if (!material) continue; // skip blank / total rows

        let unit = '';
        for (const i of unitOrder) {
            const v = String(row[i] ?? '').trim();
            if (v) { unit = v.toUpperCase(); break; }
        }

        out.push({
            'Material': material,
            'Material Name': String(cell(row, found.name) ?? '').trim(),
            'Order Qty.': parseNumber(cell(row, found.orderQty)),
            'FOC Qty.': parseNumber(cell(row, found.focQty)),
            'Stock Qty.': parseNumber(cell(row, found.stockQty)),
            'Unit': unit
        });
    }

    if (out.length === 0) {
        return { ok: false, message: 'Đã tìm thấy đủ cột nhưng không có dòng dữ liệu nào có mã vật tư.' };
    }
    return { ok: true, rows: out };
}

// Read the NM2 stock sheet into { material: qty }
function parseNM2Sheet(workbook) {
    const table = locateTable(workbook, NM2_COLUMNS);
    if (!table.ok) {
        const looksLikeMain = locateTable(workbook, MAIN_COLUMNS).ok;
        const hint = looksLikeMain ? ' File này giống file đặt hàng, hãy kéo thả vào ô import chính.' : '';
        return { ok: false, message: describeMissingColumns(table, hint) };
    }

    const { rows, headerIndex, found } = table;
    const data = {};
    for (let r = headerIndex + 1; r < rows.length; r++) {
        const material = String(rows[r][found.material] ?? '').trim();
        const qty = parseNumber(rows[r][found.unrestricted]);
        if (material && qty > 0) {
            data[material] = (data[material] || 0) + qty;
        }
    }
    return { ok: true, data };
}

// =============================================
// --- File Upload ---
// =============================================
function setupDragDrop() {
    dropZone.addEventListener('click', () => fileInput.click());

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        const file = e.dataTransfer.files[0];
        if (file) handleFile(file);
    });
}

function setupFileInput() {
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) handleFile(file);
    });
}

function handleFile(file) {
    if (!file.name.match(/\.(xlsx|xls)$/i)) {
        showToast('Vui lòng chọn file Excel (.xlsx, .xls)', 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const parsed = parseMainSheet(workbook);
            if (!parsed.ok) {
                showToast(`Không import được "${escapeHtml(file.name)}". ${parsed.message}`, 'error', 9000);
                fileInput.value = '';
                return;
            }
            rawData = parsed.rows;
            fileNameEl.textContent = file.name;

            const diff = processData();

            // Record import history
            const historyEntry = {
                filename: file.name,
                timestamp: new Date().toISOString(),
                totalCodes: rawData.length,
                newCodes: diff.newCodes.length,
                changedCodes: diff.changedCodes.length,
                missingCodes: diff.missingCodes.length
            };
            importHistory.unshift(historyEntry);
            if (importHistory.length > 50) importHistory.pop();
            saveToStorage();

            // Keep this file's rows so the list can be re-opened later
            const lastFileSaved = saveLastFile(file.name, rawData);

            // Update import count badge
            importCountBadge.textContent = `Import #${importHistory.length}`;

            showMainContent();

            // Show import summary if there were previous imports
            if (diff.hadPreviousData) {
                showImportSummary(diff);
            }

            if (lastFileSaved) {
                showToast(`Đã tải ${rawData.length} sản phẩm thành công!`, 'success');
            } else {
                showToast(`Đã tải ${rawData.length} sản phẩm, nhưng file quá lớn nên không lưu được để mở lại lần sau`, 'error');
            }
        } catch (err) {
            console.error(err);
            showToast('Lỗi đọc file. Vui lòng kiểm tra định dạng.', 'error');
            fileInput.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
}

function setupNM2Upload() {
    if (!btnUploadNM2 || !nm2FileInput) return;
    
    btnUploadNM2.addEventListener('click', () => {
        nm2FileInput.click();
    });

    nm2FileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (!file.name.match(/\.(xlsx|xls)$/i)) {
            showToast('Vui lòng chọn file Excel (.xlsx, .xls)', 'error');
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const parsed = parseNM2Sheet(workbook);
                if (!parsed.ok) {
                    showToast(`Không tải được file NM2 "${escapeHtml(file.name)}". ${parsed.message}`, 'error', 9000);
                    nm2FileInput.value = '';
                    return;
                }

                Object.assign(nm2Data, parsed.data);
                const loaded = Object.keys(parsed.data).length;

                showToast(`Đã tải dữ liệu đối chiếu NM2 (${loaded} mã)`, 'success');
                renderTable(); // Re-render to show hints
                // Clear input so it triggers change event if selected again
                nm2FileInput.value = '';
            } catch (err) {
                console.error(err);
                showToast('Lỗi đọc file NM2. Vui lòng kiểm tra định dạng.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
    });
}

// =============================================
// --- Data Processing (Merge + Diff) ---
// =============================================
function processData() {
    threshold = parseInt(thresholdInput.value) || 0;

    const hadPreviousData = Object.keys(knownCodes).length > 0;
    const previousCodeSet = new Set(Object.keys(knownCodes));
    const newCodes = [];
    const changedCodes = [];

    // 1. Process current file data
    const currentFileMap = new Map();
    const currentItems = rawData.map((row, i) => {
        const material = String(row['Material'] || row['material'] || '').trim();
        const name = row['Material Name'] || row['material name'] || '';
        const baseOrderQty = parseNumber(row['Order Qty.'] || row['Order Qty'] || 0);
        const stockQty = parseNumber(row['Stock Qty.'] || row['Stock Qty'] || 0);
        const unit = row['Unit'] ? String(row['Unit']).toUpperCase() : findUnit(row);
        const foc = parseNumber(row['FOC Qty.'] || row['FOC Qty'] || 0);

        const orderQty = baseOrderQty + foc;

        const diff = stockQty - orderQty;
        const coverage = orderQty > 0 ? (stockQty / orderQty) : Infinity;
        const usagePercent = stockQty > 0 ? Math.min((orderQty / stockQty) * 100, 100) : (orderQty > 0 ? 100 : 0);

        let status;
        if (diff < 0) {
            status = 'critical';
        } else if (diff <= threshold) {
            status = 'warning';
        } else {
            status = 'safe';
        }

        // Check if this is a new code or changed
        const stored = knownCodes[material];
        let isNew = false;
        let hasChanged = false;
        let prevOrderQty = null;
        let prevStockQty = null;
        let noteStatus = NOTE_STATUS.UNNOTED;
        let noteText = '';

        if (stored) {
            noteStatus = stored.noteStatus || NOTE_STATUS.UNNOTED;
            noteText = stored.noteText || '';
            if (stored.lastOrderQty !== orderQty || stored.lastStockQty !== stockQty) {
                hasChanged = true;
                prevOrderQty = stored.lastOrderQty;
                prevStockQty = stored.lastStockQty;
                changedCodes.push(material);
            }
        } else if (hadPreviousData) {
            isNew = true;
            newCodes.push(material);
        }

        const item = {
            index: i + 1,
            material,
            name,
            orderQty,
            stockQty,
            unit,
            foc,
            diff,
            coverage,
            usagePercent,
            status,
            inCurrentFile: true,
            isNew,
            hasChanged,
            prevOrderQty,
            prevStockQty,
            noteStatus,
            noteText
        };

        currentFileMap.set(material, item);
        return item;
    });

    // 2. Add previously known codes that are NOT in the current file
    const missingCodes = [];
    const ghostItems = [];
    Object.entries(knownCodes).forEach(([material, stored]) => {
        if (!currentFileMap.has(material)) {
            missingCodes.push(material);

            const orderQty = stored.lastOrderQty || 0;
            const stockQty = stored.lastStockQty || 0;
            const diff = stockQty - orderQty;
            const coverage = orderQty > 0 ? (stockQty / orderQty) : Infinity;
            const usagePercent = stockQty > 0 ? Math.min((orderQty / stockQty) * 100, 100) : (orderQty > 0 ? 100 : 0);

            let status;
            if (diff < 0) {
                status = 'critical';
            } else if (diff <= threshold) {
                status = 'warning';
            } else {
                status = 'safe';
            }

            ghostItems.push({
                index: 0, // will be assigned later
                material,
                name: stored.name || '',
                orderQty,
                stockQty,
                unit: stored.unit || '',
                foc: 0,
                diff,
                coverage,
                usagePercent,
                status,
                inCurrentFile: false,
                isNew: false,
                hasChanged: false,
                prevOrderQty: null,
                prevStockQty: null,
                noteStatus: stored.noteStatus || NOTE_STATUS.UNNOTED,
                noteText: stored.noteText || ''
            });
        }
    });

    // 3. Merge: current items first, then ghost items
    processedData = [...currentItems, ...ghostItems];
    processedData.forEach((item, i) => item.index = i + 1);

    // 4. Update knownCodes storage
    currentItems.forEach(item => {
        knownCodes[item.material] = {
            noteStatus: item.noteStatus,
            noteText: item.noteText,
            name: item.name,
            lastOrderQty: item.orderQty,
            lastStockQty: item.stockQty,
            unit: item.unit,
            firstSeen: knownCodes[item.material]?.firstSeen || new Date().toISOString(),
            lastSeen: new Date().toISOString()
        };
    });

    saveToStorage();
    updateNotesCount();
    updateSavedDataIndicator();
    updateDashboard();
    updateFilters();
    renderTable();

    lastImportDiff = { newCodes, changedCodes, missingCodes, hadPreviousData };
    return lastImportDiff;
}

function findUnit(row) {
    const keys = Object.keys(row);
    for (let k of keys) {
        const val = row[k];
        if (typeof val === 'string' && ['BAG', 'BOX', 'CAN', 'KG', 'PCS', 'CTN', 'PAC', 'SET'].includes(val.toUpperCase())) {
            return val.toUpperCase();
        }
    }
    return '';
}

// =============================================
// --- Import Summary ---
// =============================================
function setupImportSummary() {
    btnDismissSummary.addEventListener('click', () => {
        importSummary.classList.add('hidden');
    });
}

function showImportSummary(diff) {
    document.getElementById('summaryNew').textContent = diff.newCodes.length;
    document.getElementById('summaryMissing').textContent = diff.missingCodes.length;
    document.getElementById('summaryChanged').textContent = diff.changedCodes.length;

    const notedCount = Object.values(knownCodes).filter(c =>
        c.noteStatus && c.noteStatus !== NOTE_STATUS.UNNOTED
    ).length;
    document.getElementById('summaryNoted').textContent = notedCount;

    importSummary.classList.remove('hidden');
}

// =============================================
// --- Dashboard ---
// =============================================
function updateDashboard() {
    const inFile = processedData.filter(d => d.inCurrentFile);
    const total = inFile.length;
    const safe = inFile.filter(d => d.status === 'safe').length;
    const warning = inFile.filter(d => d.status === 'warning').length;
    const critical = inFile.filter(d => d.status === 'critical').length;

    const validCoverage = inFile.filter(d => d.coverage !== Infinity && d.orderQty > 0);
    const avgCoverage = validCoverage.length > 0
        ? (validCoverage.reduce((sum, d) => sum + d.coverage, 0) / validCoverage.length)
        : 0;

    animateCounter('totalItems', total);
    animateCounter('safeItems', safe);
    animateCounter('warningItems', warning);
    animateCounter('criticalItems', critical);
    document.getElementById('avgCoverage').textContent = avgCoverage.toFixed(1) + 'x';

    // Pulse cards
    document.querySelectorAll('.card').forEach(c => {
        c.classList.remove('card-pulse');
        void c.offsetWidth;
        c.classList.add('card-pulse');
    });
}

function animateCounter(id, target) {
    const el = document.getElementById(id);
    const start = parseInt(el.textContent) || 0;
    const duration = 500;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(start + (target - start) * eased);
        el.textContent = current;
        if (progress < 1) {
            requestAnimationFrame(update);
        }
    }
    requestAnimationFrame(update);
}

// =============================================
// --- Filters ---
// =============================================
function updateFilters() {
    const total = processedData.length;
    const inFile = processedData.filter(d => d.inCurrentFile);
    const safe = inFile.filter(d => d.status === 'safe').length;
    const warning = inFile.filter(d => d.status === 'warning').length;
    const critical = inFile.filter(d => d.status === 'critical').length;
    const newItems = processedData.filter(d => d.isNew).length;
    const noted = processedData.filter(d => d.noteStatus !== NOTE_STATUS.UNNOTED).length;
    const notInFile = processedData.filter(d => !d.inCurrentFile).length;

    document.getElementById('countAll').textContent = total;
    document.getElementById('countSafe').textContent = safe;
    document.getElementById('countWarning').textContent = warning;
    document.getElementById('countCritical').textContent = critical;
    document.getElementById('countNew').textContent = newItems;
    document.getElementById('countNoted').textContent = noted;
    document.getElementById('countNotInFile').textContent = notInFile;
}

function setupFilters() {
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderTable();
        });
    });
}

// =============================================
// --- Search ---
// =============================================
function setupSearch() {
    let debounceTimer;
    searchInput.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            currentSearch = searchInput.value.trim().toLowerCase();
            renderTable();
        }, 200);
    });
}

// =============================================
// --- Threshold ---
// =============================================
function setupThreshold() {
    let debounceTimer;
    thresholdInput.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            processData();
        }, 300);
    });
}

// =============================================
// --- Sorting ---
// =============================================
function setupSort() {
    document.querySelectorAll('.th-sortable').forEach(th => {
        th.addEventListener('click', () => {
            const key = th.dataset.sort;
            if (currentSort.key === key) {
                currentSort.dir = currentSort.dir === 'asc' ? 'desc' : 'asc';
            } else {
                currentSort.key = key;
                currentSort.dir = 'asc';
            }

            document.querySelectorAll('.th-sortable').forEach(t => {
                t.classList.remove('sort-asc', 'sort-desc');
            });
            th.classList.add(currentSort.dir === 'asc' ? 'sort-asc' : 'sort-desc');

            renderTable();
        });
    });
}

function getSortValue(item, key) {
    switch (key) {
        case 'index': return item.index;
        case 'material': return item.material;
        case 'name': return item.name;
        case 'order': return item.orderQty;
        case 'stock': return item.stockQty;
        case 'diff': return item.diff;
        case 'coverage': return item.coverage === Infinity ? 999999 : item.coverage;
        case 'usage': return item.usagePercent;
        default: return 0;
    }
}

// =============================================
// --- Render Table ---
// =============================================
function renderTable() {
    let filtered = [...processedData];

    // Apply filter
    switch (currentFilter) {
        case 'all':
            break;
        case 'critical':
            filtered = filtered.filter(d => d.status === 'critical' && d.inCurrentFile);
            break;
        case 'warning':
            filtered = filtered.filter(d => d.status === 'warning' && d.inCurrentFile);
            break;
        case 'safe':
            filtered = filtered.filter(d => d.status === 'safe' && d.inCurrentFile);
            break;
        case 'new':
            filtered = filtered.filter(d => d.isNew);
            break;
        case 'noted':
            filtered = filtered.filter(d => d.noteStatus !== NOTE_STATUS.UNNOTED);
            break;
        case 'not-in-file':
            filtered = filtered.filter(d => !d.inCurrentFile);
            break;
    }

    // Apply search
    if (currentSearch) {
        filtered = filtered.filter(d =>
            d.material.toLowerCase().includes(currentSearch) ||
            d.name.toLowerCase().includes(currentSearch) ||
            (d.noteText && d.noteText.toLowerCase().includes(currentSearch))
        );
    }

    // Apply sort — but ghost items always go to the bottom
    const inFileItems = filtered.filter(d => d.inCurrentFile);
    const ghostItems = filtered.filter(d => !d.inCurrentFile);

    const sortFn = (a, b) => {
        let aVal = getSortValue(a, currentSort.key);
        let bVal = getSortValue(b, currentSort.key);

        if (typeof aVal === 'string') {
            return currentSort.dir === 'asc'
                ? aVal.localeCompare(bVal)
                : bVal.localeCompare(aVal);
        }
        return currentSort.dir === 'asc' ? aVal - bVal : bVal - aVal;
    };

    inFileItems.sort(sortFn);
    ghostItems.sort(sortFn);

    filtered = [...inFileItems, ...ghostItems];

    // Render
    if (filtered.length === 0) {
        tableBody.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    const fragment = document.createDocumentFragment();

    filtered.forEach((item, idx) => {
        const tr = document.createElement('tr');

        // Row classes
        let rowClass = '';
        if (!item.inCurrentFile) {
            rowClass = 'row-ghost';
        } else if (item.isNew) {
            rowClass = 'row-new';
            if (item.status === 'critical') rowClass += ' row-critical';
            else if (item.status === 'warning') rowClass += ' row-warning';
        } else if (item.status === 'critical') {
            rowClass = 'row-critical';
        } else if (item.status === 'warning') {
            rowClass = 'row-warning';
        }
        tr.className = rowClass;
        tr.style.animationDelay = `${Math.min(idx * 20, 400)}ms`;

        // Material cell with tag badges
        let materialTags = '';
        if (item.isNew) {
            materialTags += '<span class="tag-badge tag-new">NEW</span>';
        }
        if (item.hasChanged) {
            materialTags += '<span class="tag-badge tag-changed">⚡ SL</span>';
        }
        if (!item.inCurrentFile) {
            materialTags += '<span class="tag-badge tag-not-in-file">👻</span>';
        }

        // Diff display
        const diffSign = item.diff > 0 ? '+' : '';
        const diffClass = item.diff < 0 ? 'diff-negative' : (item.diff <= threshold ? 'diff-warning' : 'diff-positive');

        // Coverage display
        const coverageText = item.coverage === Infinity ? '∞' : item.coverage.toFixed(1) + 'x';

        // Usage bar
        const usageClass = item.usagePercent > 80 ? 'fill-critical' : (item.usagePercent > 50 ? 'fill-warning' : 'fill-safe');
        const usageColor = item.usagePercent > 80 ? 'var(--critical)' : (item.usagePercent > 50 ? 'var(--warning)' : 'var(--safe)');

        // Status badge
        const statusConfig = {
            safe: { class: 'status-safe', icon: '✓', label: 'An toàn' },
            warning: { class: 'status-warning', icon: '⚠', label: 'Cảnh báo' },
            critical: { class: 'status-critical', icon: '✕', label: 'Thiếu hàng' }
        };
        const st = statusConfig[item.status];

        // Note cell
        const noteIcon = NOTE_ICONS[item.noteStatus] || NOTE_ICONS[NOTE_STATUS.UNNOTED];
        const noteToggleClass = item.noteStatus === NOTE_STATUS.NOTED_MISSING ? 'is-noted-missing'
            : item.noteStatus === NOTE_STATUS.SUSPECTED ? 'is-suspected' : '';
        const noteTextClass = item.noteText ? 'has-text' : 'no-text';
        const noteTextDisplay = item.noteText || 'Thêm ghi chú...';

        // Quantity display for ghost items
        const qtyStyle = !item.inCurrentFile ? 'font-style: italic; opacity: 0.7;' : '';

        // NM2 hint
        let nm2Html = '';
        if (Object.keys(nm2Data).length > 0) {
            const nm2Qty = nm2Data[item.material] || 0;
            const isLow = nm2Qty < NM2_LOW_STOCK_KG;
            const title = isLow ? `Tồn kho NM2 dưới ${NM2_LOW_STOCK_KG} KG` : 'Tồn kho NM2';
            nm2Html = `<span class="nm2-hint${isLow ? ' nm2-hint-low' : ''}" title="${title}">NM2: ${formatNumber(nm2Qty)} KG</span>`;
        }

        tr.innerHTML = `
            <td class="cell-number" style="color: var(--text-muted); font-size: 0.8rem;">${item.index}</td>
            <td class="cell-material">
                <div class="cell-material-wrapper">
                    <span>${escapeHtml(item.material)}</span>
                    <button class="btn-copy-inline" data-copy-text="${escapeHtml(`${item.material} ${item.name} = ${item.stockQty} ${item.unit || ''}`.trim())}" title="Copy thông tin">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    </button>
                    ${materialTags}
                </div>
            </td>
            <td class="cell-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</td>
            <td class="cell-number" style="${qtyStyle}">${formatNumber(item.orderQty)} <span style="color:var(--text-muted);font-size:0.75rem">${item.unit}</span></td>
            <td class="cell-number" style="${qtyStyle}">${formatNumber(item.stockQty)} <span style="color:var(--text-muted);font-size:0.75rem">${item.unit}</span> ${nm2Html}</td>
            <td class="cell-diff ${diffClass}">${diffSign}${formatNumber(item.diff)}</td>
            <td class="cell-number" style="color: ${item.coverage === Infinity ? 'var(--text-muted)' : 'var(--text-primary)'}">${coverageText}</td>
            <td>
                <div class="usage-bar-container">
                    <div class="usage-bar">
                        <div class="usage-bar-fill ${usageClass}" style="width: ${item.usagePercent}%"></div>
                    </div>
                    <span class="usage-text" style="color: ${usageColor}">${item.usagePercent.toFixed(0)}%</span>
                </div>
            </td>
            <td><span class="status-badge ${st.class}">${st.icon} ${st.label}</span></td>
            <td>
                <div class="note-cell">
                    <button class="note-toggle-btn ${noteToggleClass}" data-material="${escapeHtml(item.material)}" title="Click: đổi trạng thái | Double-click: mở ghi chú">
                        ${noteIcon}
                    </button>
                    <span class="note-text-preview ${noteTextClass}" data-material="${escapeHtml(item.material)}" title="${escapeHtml(item.noteText || '')}">${escapeHtml(noteTextDisplay)}</span>
                </div>
            </td>
        `;

        fragment.appendChild(tr);
    });

    tableBody.innerHTML = '';
    tableBody.appendChild(fragment);

    // Attach event handlers
    attachNoteHandlers();
    attachCopyHandlers();
}

// =============================================
// --- Note System ---
// =============================================
function attachNoteHandlers() {
    // Single click: toggle note status
    document.querySelectorAll('.note-toggle-btn').forEach(btn => {
        let clickTimer = null;

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            // Delay single click to allow double-click detection
            if (clickTimer) clearTimeout(clickTimer);
            clickTimer = setTimeout(() => {
                const material = btn.dataset.material;
                toggleNoteStatus(material);
            }, 250);
        });

        btn.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            if (clickTimer) clearTimeout(clickTimer);
            clickTimer = null;
            const material = btn.dataset.material;
            openNoteModal(material);
        });
    });

    // Double-click on note text preview: open modal
    document.querySelectorAll('.note-text-preview').forEach(preview => {
        preview.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            const material = preview.dataset.material;
            openNoteModal(material);
        });

        preview.addEventListener('click', (e) => {
            e.stopPropagation();
            const material = preview.dataset.material;
            openNoteModal(material);
        });
    });
}

function attachCopyHandlers() {
    document.querySelectorAll('.btn-copy-inline').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const textToCopy = btn.dataset.copyText;
            navigator.clipboard.writeText(textToCopy).then(() => {
                showToast('Đã copy thành công!', 'success');
                // Change icon temporarily
                const originalSvg = btn.innerHTML;
                btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--safe)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
                setTimeout(() => {
                    btn.innerHTML = originalSvg;
                }, 1500);
            }).catch(err => {
                console.error('Copy failed', err);
                showToast('Không thể copy', 'error');
            });
        });
    });
}

function toggleNoteStatus(material) {
    const item = processedData.find(d => d.material === material);
    if (!item) return;

    const currentIdx = NOTE_CYCLE.indexOf(item.noteStatus);
    const nextIdx = (currentIdx + 1) % NOTE_CYCLE.length;
    const newStatus = NOTE_CYCLE[nextIdx];

    item.noteStatus = newStatus;

    // Update in knownCodes
    if (knownCodes[material]) {
        knownCodes[material].noteStatus = newStatus;
    } else {
        knownCodes[material] = {
            noteStatus: newStatus,
            noteText: item.noteText || '',
            name: item.name,
            lastOrderQty: item.orderQty,
            lastStockQty: item.stockQty,
            unit: item.unit,
            firstSeen: new Date().toISOString(),
            lastSeen: new Date().toISOString()
        };
    }

    saveToStorage();
    updateNotesCount();
    updateFilters();
    renderTable();

    const label = NOTE_LABELS[newStatus];
    const icon = NOTE_ICONS[newStatus];
    showToast(`${material}: ${icon} ${label}`, 'info');
}

function openNoteModal(material) {
    const item = processedData.find(d => d.material === material);
    if (!item) return;

    editingNoteMaterial = material;
    noteModalCode.textContent = material;
    noteModalName.textContent = item.name || '(Không có tên)';
    noteTextarea.value = item.noteText || '';

    // Set active status button
    document.querySelectorAll('.note-status-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.noteStatus === item.noteStatus);
    });

    noteModal.classList.remove('hidden');
    noteTextarea.focus();
}

function closeNoteModal() {
    noteModal.classList.add('hidden');
    editingNoteMaterial = null;
}

function saveNoteFromModal() {
    if (!editingNoteMaterial) return;

    const item = processedData.find(d => d.material === editingNoteMaterial);
    if (!item) return;

    // Get selected status
    const activeBtn = document.querySelector('.note-status-btn.active');
    const newStatus = activeBtn ? activeBtn.dataset.noteStatus : NOTE_STATUS.UNNOTED;
    const newText = noteTextarea.value.trim();

    item.noteStatus = newStatus;
    item.noteText = newText;

    // Update knownCodes
    if (knownCodes[editingNoteMaterial]) {
        knownCodes[editingNoteMaterial].noteStatus = newStatus;
        knownCodes[editingNoteMaterial].noteText = newText;
    } else {
        knownCodes[editingNoteMaterial] = {
            noteStatus: newStatus,
            noteText: newText,
            name: item.name,
            lastOrderQty: item.orderQty,
            lastStockQty: item.stockQty,
            unit: item.unit,
            firstSeen: new Date().toISOString(),
            lastSeen: new Date().toISOString()
        };
    }

    saveToStorage();
    updateNotesCount();
    updateFilters();
    renderTable();
    closeNoteModal();

    showToast(`Đã lưu ghi chú cho ${editingNoteMaterial}`, 'success');
}

function setupNoteModal() {
    btnNoteSave.addEventListener('click', saveNoteFromModal);
    btnNoteCancel.addEventListener('click', closeNoteModal);
    btnNoteClose.addEventListener('click', closeNoteModal);

    // Click overlay to close
    noteModal.addEventListener('click', (e) => {
        if (e.target === noteModal) closeNoteModal();
    });

    // Status button toggle
    document.querySelectorAll('.note-status-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.note-status-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    // Ctrl+Enter to save
    noteTextarea.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            saveNoteFromModal();
        }
    });
}

// =============================================
// --- Notes Panel (Sidebar) ---
// =============================================
function setupNotesPanel() {
    btnNotesPanel.addEventListener('click', openNotesPanel);
    btnClosePanel.addEventListener('click', closeNotesPanel);
    notesPanelOverlay.addEventListener('click', closeNotesPanel);

    // Tab switching
    document.querySelectorAll('.notes-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.notes-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const tabName = tab.dataset.tab;
            document.getElementById('notedListTab').classList.toggle('hidden', tabName !== 'noted');
            document.getElementById('historyTab').classList.toggle('hidden', tabName !== 'history');
        });
    });

    // Export notes
    btnExportNotes.addEventListener('click', exportNotesCSV);

    // Clear history
    btnClearHistory.addEventListener('click', clearAllStorage);

    // Clear saved data (on upload page)
    btnClearSaved.addEventListener('click', clearAllStorage);
}

function openNotesPanel() {
    renderNotedList();
    renderImportHistory();
    notesPanel.classList.remove('hidden');
    notesPanelOverlay.classList.remove('hidden');
}

function closeNotesPanel() {
    notesPanel.classList.add('hidden');
    notesPanelOverlay.classList.add('hidden');
}

function renderNotedList() {
    const notedList = document.getElementById('notedList');
    const notedEmpty = document.getElementById('notedEmpty');

    const notedItems = Object.entries(knownCodes)
        .filter(([_, data]) => data.noteStatus && data.noteStatus !== NOTE_STATUS.UNNOTED)
        .sort((a, b) => {
            // Sort noted-missing first, then suspected
            const order = { [NOTE_STATUS.NOTED_MISSING]: 0, [NOTE_STATUS.SUSPECTED]: 1 };
            return (order[a[1].noteStatus] || 2) - (order[b[1].noteStatus] || 2);
        });

    if (notedItems.length === 0) {
        notedList.innerHTML = '';
        notedEmpty.classList.remove('hidden');
        return;
    }

    notedEmpty.classList.add('hidden');

    notedList.innerHTML = notedItems.map(([material, data]) => {
        const statusClass = data.noteStatus === NOTE_STATUS.NOTED_MISSING ? 'status-noted-missing' : 'status-suspected';
        const statusLabel = NOTE_LABELS[data.noteStatus];
        const icon = NOTE_ICONS[data.noteStatus];
        const noteText = data.noteText ? `<div class="noted-item-text">"${escapeHtml(data.noteText)}"</div>` : '';

        return `
            <div class="noted-item" data-material="${escapeHtml(material)}">
                <div class="noted-item-header">
                    <span class="noted-item-code">${escapeHtml(material)}</span>
                    <span class="noted-item-status ${statusClass}">${icon} ${statusLabel}</span>
                </div>
                <div class="noted-item-name">${escapeHtml(data.name || '')}</div>
                ${noteText}
            </div>
        `;
    }).join('');

    // Click to open note modal
    notedList.querySelectorAll('.noted-item').forEach(item => {
        item.addEventListener('click', () => {
            const material = item.dataset.material;
            closeNotesPanel();
            // Small delay for panel close animation
            setTimeout(() => openNoteModal(material), 150);
        });
    });
}

function renderImportHistory() {
    const historyList = document.getElementById('importHistoryList');
    const historyEmpty = document.getElementById('historyEmpty');

    if (importHistory.length === 0) {
        historyList.innerHTML = '';
        historyEmpty.classList.remove('hidden');
        return;
    }

    historyEmpty.classList.add('hidden');

    historyList.innerHTML = importHistory.map(entry => {
        const date = new Date(entry.timestamp);
        const timeStr = date.toLocaleString('vi-VN', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });

        return `
            <div class="history-item">
                <div class="history-item-header">
                    <span class="history-item-file">${escapeHtml(entry.filename)}</span>
                    <span class="history-item-time">${timeStr}</span>
                </div>
                <div class="history-item-stats">
                    <span class="history-stat">📦 ${entry.totalCodes} mã</span>
                    ${entry.newCodes > 0 ? `<span class="history-stat" style="color:var(--new-color)">🆕 ${entry.newCodes} mới</span>` : ''}
                    ${entry.changedCodes > 0 ? `<span class="history-stat" style="color:var(--warning)">⚡ ${entry.changedCodes} thay đổi</span>` : ''}
                    ${entry.missingCodes > 0 ? `<span class="history-stat" style="color:var(--ghost-color)">👻 ${entry.missingCodes} không có</span>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

// =============================================
// --- Export ---
// =============================================
function setupExport() {
    btnExport.addEventListener('click', () => {
        if (processedData.length === 0) return;

        const headers = ['#', 'Mã SP', 'Tên sản phẩm', 'Đơn vị', 'Đặt hàng', 'Tồn kho', 'Chênh lệch', 'Đáp ứng (lần)', '% Sử dụng', 'Trạng thái', 'Note', 'Ghi chú', 'Trong file hiện tại', 'Mã mới'];
        const statusLabel = { safe: 'An toàn', warning: 'Cảnh báo', critical: 'Thiếu hàng' };

        const rows = processedData.map(d => [
            d.index,
            d.material,
            `"${d.name}"`,
            d.unit,
            d.orderQty,
            d.stockQty,
            d.diff,
            d.coverage === Infinity ? '∞' : d.coverage.toFixed(1),
            d.usagePercent.toFixed(1) + '%',
            statusLabel[d.status],
            NOTE_LABELS[d.noteStatus] || 'Chưa note',
            `"${d.noteText || ''}"`,
            d.inCurrentFile ? 'Có' : 'Không',
            d.isNew ? 'Mới' : ''
        ]);

        const BOM = '\uFEFF';
        const csv = BOM + headers.join(',') + '\n' + rows.map(r => r.join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'checkstock_report.csv';
        a.click();
        URL.revokeObjectURL(url);

        showToast('Đã xuất báo cáo CSV!', 'success');
    });
}

function exportNotesCSV() {
    const notedItems = Object.entries(knownCodes)
        .filter(([_, data]) => data.noteStatus && data.noteStatus !== NOTE_STATUS.UNNOTED);

    if (notedItems.length === 0) {
        showToast('Chưa có mã nào được note', 'info');
        return;
    }

    const headers = ['Mã SP', 'Tên sản phẩm', 'Trạng thái Note', 'Ghi chú', 'Đặt hàng (lần cuối)', 'Tồn kho (lần cuối)', 'Lần đầu thấy', 'Lần cuối thấy'];

    const rows = notedItems.map(([material, data]) => [
        material,
        `"${data.name || ''}"`,
        NOTE_LABELS[data.noteStatus] || '',
        `"${data.noteText || ''}"`,
        data.lastOrderQty || 0,
        data.lastStockQty || 0,
        data.firstSeen ? new Date(data.firstSeen).toLocaleString('vi-VN') : '',
        data.lastSeen ? new Date(data.lastSeen).toLocaleString('vi-VN') : ''
    ]);

    const BOM = '\uFEFF';
    const csv = BOM + headers.join(',') + '\n' + rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'checkstock_notes.csv';
    a.click();
    URL.revokeObjectURL(url);

    showToast(`Đã xuất ${notedItems.length} mã đã note!`, 'success');
}

// =============================================
// --- Change File ---
// =============================================
function setupChangeFile() {
    btnChangeFile.addEventListener('click', () => {
        mainContent.classList.add('hidden');
        uploadSection.classList.remove('hidden');
        importSummary.classList.add('hidden');
        fileInput.value = '';
        updateSavedDataIndicator();
    });
}

// =============================================
// --- Show Main Content ---
// =============================================
function showMainContent() {
    uploadSection.classList.add('hidden');
    mainContent.classList.remove('hidden');
    btnExport.disabled = false;

    // Animate cards
    document.querySelectorAll('.card').forEach(card => {
        card.classList.add('animate-in');
    });
}

// =============================================
// --- Toast Notifications ---
// =============================================
function showToast(message, type = 'info', duration = 3000) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    const icons = {
        success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
        error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
        info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };

    toast.innerHTML = `${icons[type] || icons.info}<span>${message}</span>`;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add('toast-show');
    });

    setTimeout(() => {
        toast.classList.remove('toast-show');
        toast.classList.add('toast-hide');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// =============================================
// --- Utilities ---
// =============================================
function formatNumber(num) {
    if (num === null || num === undefined) return '0';
    return new Intl.NumberFormat('vi-VN').format(num);
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// =============================================
// --- Boot ---
// =============================================
document.addEventListener('DOMContentLoaded', init);
