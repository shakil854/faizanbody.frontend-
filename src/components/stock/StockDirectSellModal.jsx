import React, { useState, useEffect, useMemo } from 'react';
import { stockService } from '../../services/stockService';

function getTodayIso() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function createEmptyLine() {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemSearch: '',
    item_id: '',
    quantity: '',
    unit_price: '',
  };
}

/**
 * StockDirectSellModal
 * Allows selling stock items directly to a selected Truck Account,
 * auto-deducting stock (OUT) and creating an Udhar entry in the Truck Account khata.
 */
export function StockDirectSellModal({
  isOpen,
  onClose,
  items = [],
  canViewUnitPrice = false,
  onSuccess,
  onReturnSuccess,
}) {
  const [activeTab, setActiveTab] = useState('new'); // 'new' | 'history'
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [localItems, setLocalItems] = useState(items);
  const [accountSearch, setAccountSearch] = useState('');
  const [truckAccountId, setTruckAccountId] = useState('');
  const [date, setDate] = useState(getTodayIso);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState(() => [createEmptyLine()]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // History state
  const [historyList, setHistoryList] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [returningId, setReturningId] = useState(null);
  const [confirmReturnId, setConfirmReturnId] = useState(null);

  useEffect(() => {
    setLocalItems(items);
  }, [items]);

  const fetchHistory = () => {
    setHistoryLoading(true);
    stockService
      .getDirectSellHistory()
      .then((res) => {
        if (Array.isArray(res?.data)) {
          setHistoryList(res.data);
        }
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Failed to load sell history');
      })
      .finally(() => {
        setHistoryLoading(false);
      });
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('new');
    setAccountSearch('');
    setTruckAccountId('');
    setDate(getTodayIso());
    setNotes('');
    setLines([createEmptyLine()]);
    setError('');
    setHistorySearch('');
    setConfirmReturnId(null);

    let cancelled = false;
    setAccountsLoading(true);
    stockService
      .getDirectSellAccounts()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data)) {
          setAccounts(res.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Failed to load Truck Accounts');
        }
      })
      .finally(() => {
        if (!cancelled) setAccountsLoading(false);
      });

    setHistoryLoading(true);
    stockService
      .getDirectSellHistory()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data)) {
          setHistoryList(res.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    if (!items || items.length === 0) {
      stockService
        .getItems()
        .then((res) => {
          if (!cancelled && Array.isArray(res?.data)) {
            setLocalItems(res.data);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, items]);

  const itemsById = useMemo(() => {
    const map = new Map();
    localItems.forEach((it) => map.set(String(it.id), it));
    return map;
  }, [localItems]);

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        (a.party_name || '').toLowerCase().includes(q) ||
        (a.truck_no || '').toLowerCase().includes(q) ||
        String(a.page_no || '').includes(q)
    );
  }, [accounts, accountSearch]);

  const grandTotal = useMemo(() => {
    return lines.reduce((sum, l) => {
      const qty = parseFloat(l.quantity) || 0;
      const rate = parseFloat(l.unit_price) || 0;
      return sum + qty * rate;
    }, 0);
  }, [lines]);

  const handleLineChange = (lineKey, field, value) => {
    setError('');
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== lineKey) return line;
        if (field === 'item_id') {
          const selected = itemsById.get(String(value));
          const defaultRate =
            canViewUnitPrice && selected?.unit_price !== null && selected?.unit_price !== undefined
              ? String(selected.unit_price)
              : '';
          return {
            ...line,
            item_id: value,
            unit_price: defaultRate,
          };
        }
        return { ...line, [field]: value };
      })
    );
  };

  const handleAddLine = () => {
    setLines((prev) => [...prev, createEmptyLine()]);
  };

  const handleRemoveLine = (lineKey) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== lineKey) : prev));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!truckAccountId) {
      setError('Please select a Truck Account.');
      return;
    }

    const requestedTotals = new Map();
    const payloadItems = [];

    for (let idx = 0; idx < lines.length; idx += 1) {
      const l = lines[idx];
      const stockItem = itemsById.get(String(l.item_id));
      if (!stockItem) {
        setError(`Row ${idx + 1}: Please select a stock item.`);
        return;
      }
      const qty = parseFloat(l.quantity);
      if (isNaN(qty) || qty <= 0) {
        setError(`Row ${idx + 1} (${stockItem.name}): Enter a valid quantity greater than 0.`);
        return;
      }
      const rate = parseFloat(l.unit_price);
      if (isNaN(rate) || rate < 0) {
        setError(`Row ${idx + 1} (${stockItem.name}): Enter a valid rate (₹).`);
        return;
      }

      const prevQty = requestedTotals.get(stockItem.id) || 0;
      const totalReq = prevQty + qty;
      if (totalReq > Number(stockItem.quantity)) {
        setError(
          `Insufficient stock for "${stockItem.name}". Available: ${stockItem.quantity} ${stockItem.unit}`
        );
        return;
      }
      requestedTotals.set(stockItem.id, totalReq);

      payloadItems.push({
        item_id: stockItem.id,
        quantity: qty,
        unit_price: rate,
      });
    }

    try {
      setSubmitting(true);
      const res = await stockService.directSell({
        truck_account_id: Number(truckAccountId),
        date,
        notes: notes.trim(),
        items: payloadItems,
      });
      if (onSuccess) onSuccess(res?.data);
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Direct sell failed');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyList;
    return historyList.filter(
      (h) =>
        (h.party_name || '').toLowerCase().includes(q) ||
        (h.truck_no || '').toLowerCase().includes(q) ||
        (h.notes || '').toLowerCase().includes(q) ||
        (h.items || []).some((it) => (it.name || '').toLowerCase().includes(q))
    );
  }, [historyList, historySearch]);

  if (!isOpen) return null;

  const handleReturnSell = async (sellId) => {
    setError('');
    try {
      setReturningId(sellId);
      const res = await stockService.returnDirectSell(sellId);
      setHistoryList((prev) => prev.filter((h) => h.id !== sellId));
      setConfirmReturnId(null);
      if (onReturnSuccess) onReturnSuccess(res?.data);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to return direct sell');
    } finally {
      setReturningId(null);
    }
  };

  const formatCurrency = (val) =>
    '₹' + (Number(val) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  return (
    <div className="stock-modal-overlay" onClick={onClose}>
      <div
        className="stock-modal-card modal-lg"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="stock-modal-header">
          <div className="stock-header-title-box">
            <span className="stock-header-badge">Direct Sell</span>
            <h2 className="stock-header-title">Direct Stock Sell to Truck Account</h2>
            <p className="stock-header-subtitle">
              Stock deducts automatically &amp; Udhar entry is added to the selected Truck Account
            </p>
          </div>
          <button
            type="button"
            className="stock-close-circle-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Mode Tabs: New Sell vs Sell History */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            padding: '0.6rem 1.25rem',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab('new');
              setError('');
            }}
            style={{
              flex: 1,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              border: activeTab === 'new' ? '1px solid #2563eb' : '1px solid #e2e8f0',
              background: activeTab === 'new' ? '#2563eb' : '#ffffff',
              color: activeTab === 'new' ? '#ffffff' : '#475569',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            🛒 New Sell
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              setError('');
              fetchHistory();
            }}
            style={{
              flex: 1,
              padding: '0.5rem 0.75rem',
              borderRadius: '10px',
              border: activeTab === 'history' ? '1px solid #2563eb' : '1px solid #e2e8f0',
              background: activeTab === 'history' ? '#2563eb' : '#ffffff',
              color: activeTab === 'history' ? '#ffffff' : '#475569',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            📜 Sell History ({historyList.length})
          </button>
        </div>

        {activeTab === 'history' ? (
          <div className="stock-modal-form-shell">
            <div className="stock-modal-body">
              {error && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    borderRadius: '10px',
                    padding: '0.65rem 0.85rem',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    marginBottom: '0.9rem',
                  }}
                >
                  ⚠️ {error}
                </div>
              )}

              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Search history by party name, truck no, or item..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />
              </div>

              {historyLoading && historyList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                  Loading sell history...
                </div>
              ) : filteredHistory.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                  {historySearch ? 'No matching sell records found.' : 'No direct sell records yet.'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {filteredHistory.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        padding: '0.8rem',
                        background: '#ffffff',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '0.5rem',
                          marginBottom: '0.45rem',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0f172a' }}>
                            🚛 {h.party_name}
                            {h.truck_no ? ` — ${h.truck_no}` : ''}
                            {h.page_no ? ` (Page ${h.page_no})` : ''}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            📅 {h.date}
                          </div>
                        </div>
                        <div
                          style={{
                            fontWeight: 800,
                            fontSize: '0.95rem',
                            color: '#047857',
                            background: '#ecfdf5',
                            border: '1px solid #a7f3d0',
                            borderRadius: '8px',
                            padding: '2px 8px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatCurrency(h.total_amount)}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.25rem',
                          padding: '0.45rem 0.6rem',
                          background: '#f8fafc',
                          borderRadius: '8px',
                          fontSize: '0.8rem',
                          color: '#334155',
                          marginBottom: '0.5rem',
                        }}
                      >
                        {(h.items || []).map((it, idx) => (
                          <div
                            key={`${h.id}-${idx}`}
                            style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}
                          >
                            <span>
                              • <strong>{it.name}</strong> ({it.quantity} {it.unit} × ₹{it.unit_price})
                            </span>
                            <strong>{formatCurrency(it.line_total)}</strong>
                          </div>
                        ))}
                      </div>

                      {h.notes && (
                        <div style={{ fontSize: '0.76rem', color: '#475569', marginBottom: '0.5rem' }}>
                          📝 {h.notes}
                        </div>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                        {confirmReturnId === h.id ? (
                          <>
                            <span style={{ fontSize: '0.75rem', color: '#b91c1c', alignSelf: 'center', fontWeight: 600 }}>
                              Return to stock &amp; delete entry?
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setConfirmReturnId(null)}
                              disabled={returningId === h.id}
                              style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                            >
                              No
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReturnSell(h.id)}
                              disabled={returningId === h.id}
                              style={{
                                padding: '0.3rem 0.7rem',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                borderRadius: '8px',
                                border: '1px solid #dc2626',
                                background: '#dc2626',
                                color: '#ffffff',
                                cursor: 'pointer',
                              }}
                            >
                              {returningId === h.id ? 'Returning...' : 'Yes, Return & Delete'}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmReturnId(h.id)}
                            style={{
                              padding: '0.35rem 0.75rem',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              borderRadius: '8px',
                              border: '1px solid #fecaca',
                              background: '#fef2f2',
                              color: '#b91c1c',
                              cursor: 'pointer',
                            }}
                          >
                            ↩️ Return / Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="stock-modal-footer">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="stock-modal-form-shell">
          <div className="stock-modal-body">
            {error && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  borderRadius: '10px',
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  marginBottom: '0.9rem',
                }}
              >
                ⚠️ {error}
              </div>
            )}

            {/* Truck Account & Date */}
            <div className="stock-two-col-grid" style={{ marginBottom: '1rem' }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Select Truck Account <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Search party name, truck no, page..."
                  value={accountSearch}
                  onChange={(e) => setAccountSearch(e.target.value)}
                  style={{ marginBottom: '0.4rem', fontSize: '0.84rem' }}
                  disabled={submitting || accountsLoading}
                />
                <select
                  className="form-input"
                  value={truckAccountId}
                  onChange={(e) => {
                    setTruckAccountId(e.target.value);
                    setError('');
                  }}
                  disabled={submitting || accountsLoading}
                >
                  <option value="">
                    {accountsLoading
                      ? 'Loading Truck Accounts...'
                      : filteredAccounts.length === 0
                      ? 'No Truck Accounts found'
                      : '-- Select Truck Account --'}
                  </option>
                  {filteredAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.party_name}
                      {acc.truck_no ? ` — ${acc.truck_no}` : ''}
                      {acc.page_no ? ` (Page ${acc.page_no})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Sale Date
                </label>
                <input
                  type="date"
                  className="form-input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>

            {/* Stock Items Section */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.5rem',
              }}
            >
              <label className="form-label" style={{ fontWeight: 700, margin: 0 }}>
                Stock Items <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAddLine}
                disabled={submitting}
                style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem', fontWeight: 600 }}
              >
                + Add Item
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem' }}>
              {lines.map((line, index) => {
                const selectedItem = itemsById.get(String(line.item_id));
                const qtyNum = parseFloat(line.quantity) || 0;
                const rateNum = parseFloat(line.unit_price) || 0;
                const lineTotal = qtyNum * rateNum;

                return (
                  <div
                    key={line.key}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '0.75rem',
                      background: '#f8fafc',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.45rem',
                      }}
                    >
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                        Item #{index + 1}
                      </span>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.key)}
                          disabled={submitting}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#ef4444',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          Remove ✕
                        </button>
                      )}
                    </div>

                    {/* Stock Item Search + Selector */}
                    <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Search stock item by name, category, rack..."
                        value={line.itemSearch || ''}
                        onChange={(e) => handleLineChange(line.key, 'itemSearch', e.target.value)}
                        style={{ marginBottom: '0.4rem', fontSize: '0.84rem' }}
                        disabled={submitting}
                      />
                      <select
                        className="form-input"
                        value={line.item_id}
                        onChange={(e) => handleLineChange(line.key, 'item_id', e.target.value)}
                        disabled={submitting}
                      >
                        <option value="">-- Select Stock Item --</option>
                        {localItems
                          .filter((it) => {
                            if (String(it.id) === String(line.item_id)) return true;
                            const q = (line.itemSearch || '').trim().toLowerCase();
                            if (!q) return true;
                            return (
                              (it.name || '').toLowerCase().includes(q) ||
                              (it.category_name || '').toLowerCase().includes(q) ||
                              (it.location || '').toLowerCase().includes(q)
                            );
                          })
                          .map((it) => (
                            <option key={it.id} value={it.id} disabled={Number(it.quantity) <= 0}>
                              {it.name} ({it.category_name}) — Avail: {it.quantity} {it.unit}
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* Auto-fetched details from Stock */}
                    {selectedItem && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '0.5rem',
                          fontSize: '0.75rem',
                          color: '#334155',
                          marginBottom: '0.55rem',
                          padding: '0.35rem 0.55rem',
                          background: '#ffffff',
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <span>📦 Category: <strong>{selectedItem.category_name}</strong></span>
                        <span>📏 Unit: <strong>{selectedItem.unit}</strong></span>
                        <span>
                          📊 Available: <strong>{selectedItem.quantity} {selectedItem.unit}</strong>
                        </span>
                        {selectedItem.location && (
                          <span>📍 Rack: <strong>{selectedItem.location}</strong></span>
                        )}
                      </div>
                    )}

                    {/* Quantity & Unit Rate */}
                    <div className="stock-two-col-grid">
                      <div className="form-group">
                        <label className="form-label" style={{ fontWeight: 600, fontSize: '0.8rem' }}>
                          Quantity {selectedItem ? `(${selectedItem.unit})` : ''} *
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          className="form-input"
                          placeholder="0"
                          value={line.quantity}
                          onChange={(e) => handleLineChange(line.key, 'quantity', e.target.value)}
                          disabled={submitting}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label" style={{ fontWeight: 600, fontSize: '0.8rem' }}>
                          Rate / Unit Price (₹{selectedItem ? `/${selectedItem.unit}` : ''}) *
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="form-input"
                          placeholder="Enter bhav ₹"
                          value={line.unit_price}
                          onChange={(e) => handleLineChange(line.key, 'unit_price', e.target.value)}
                          disabled={submitting}
                        />
                      </div>
                    </div>

                    {selectedItem && (qtyNum > 0 || rateNum > 0) && (
                      <div
                        style={{
                          marginTop: '0.45rem',
                          textAlign: 'right',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          color: '#047857',
                        }}
                      >
                        Item Total: {formatCurrency(lineTotal)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Optional Notes */}
            <div className="form-group" style={{ marginBottom: '0.9rem' }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Note (Optional)
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Driver name, slip no, extra remark..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={submitting}
              />
            </div>

            {/* Grand Total Summary */}
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: '12px',
                padding: '0.75rem 1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontSize: '0.78rem', color: '#065f46', fontWeight: 600 }}>
                  Truck Account Udhar Entry Amount
                </div>
                <div style={{ fontSize: '0.72rem', color: '#047857' }}>
                  {lines.filter((l) => l.item_id).length} item(s) selected
                </div>
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#047857' }}>
                {formatCurrency(grandTotal)}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="stock-modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Saving...' : `Confirm Sell (${formatCurrency(grandTotal)})`}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}

export default StockDirectSellModal;

