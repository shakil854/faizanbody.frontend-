import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DEFAULT_ORDER_DATA, ORDER_SECTIONS, calculateOrderProgress } from './orderConstants';
import { DigitalSignaturePad } from './DigitalSignaturePad';
import { OrderComboboxInput } from './OrderComboboxInput';
import { useAuth } from '../../context/AuthContext';
import { workerService } from '../../services/workerService';
import { orderService } from '../../services/orderService';

export function OrderFormModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  mode = 'view',
  onToggleTask,
  onUpdateWorkerDates,
  onViewJobSheet,
}) {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('orders:edit');
  const canCreate = hasPermission('orders:create');
  const canPrint = hasPermission('orders:print');
  const canTasks = hasPermission('orders:tasks');
  const canWorkerDates = hasPermission('orders:worker_dates') || canEdit;
  const canSignatures = hasPermission('orders:signatures');

  const [formData, setFormData] = useState(DEFAULT_ORDER_DATA);
  const [currentMode, setCurrentMode] = useState(mode || 'view');
  const [workersList, setWorkersList] = useState([]);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [syncToBatch, setSyncToBatch] = useState(true);
  const scrollRef = useRef(null);
  const lastModeSwitchRef = useRef(0);

  const batchSiblingCount = React.useMemo(() => {
    if (!initialData?.id) return 0;
    const cached = orderService.getCachedOrders() || [];
    if (initialData.batch_group_id) {
      const count = cached.filter((o) => o.batch_group_id === initialData.batch_group_id).length;
      return count > 1 ? count : 2;
    }
    const notes = typeof initialData.notes === 'string' ? initialData.notes : '';
    const match = notes.match(/^(Approved from Quotation [^\s•(]+)\s+\(ગાડી \d+\/(\d+)\)/);
    if (match) {
      const prefix = `${match[1]} (ગાડી `;
      const count = cached.filter((o) => typeof o.notes === 'string' && o.notes.startsWith(prefix)).length;
      return count > 1 ? count : Number(match[2]) || 0;
    }
    return 0;
  }, [initialData, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setSyncToBatch(true);
    }
  }, [isOpen, initialData?.id]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const unsub = workerService.subscribe((data) => {
      if (active && Array.isArray(data) && data.length > 0) {
        setWorkersList(data);
      }
    });
    orderService.getWorkerOptions().then((res) => {
      if (active && res?.success && Array.isArray(res.data)) {
        setWorkersList(res.data);
      }
    }).catch(() => {
      workerService.getWorkers().then((res) => {
        if (active && res?.success && Array.isArray(res.data)) {
          setWorkersList(res.data);
        }
      }).catch(() => {});
    });
    return () => {
      active = false;
      unsub();
    };
  }, [isOpen]);

  const workerNames = Array.from(
    new Set(
      (workersList || [])
        .map((w) => (w.name || "").trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const renderThreeBoxes = (idPrefix, boxes, onBoxChange) => (
    <div className="three-blank-boxes-group">
      <select
        id={`${idPrefix}-0`}
        data-nav-id={`${idPrefix}-0`}
        className="box-rect-input box-worker-select"
        value={boxes[0] || ""}
        onChange={(e) => onBoxChange(0, e.target.value)}
        disabled={isViewMode && !canWorkerDates}
        title="Worker Name"
      >
        <option value="">Worker</option>
        {boxes[0] && !workerNames.includes(boxes[0]) && (
          <option value={boxes[0]}>{boxes[0]}</option>
        )}
        {workerNames.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
      <input
        id={`${idPrefix}-1`}
        data-nav-id={`${idPrefix}-1`}
        type="date"
        title="Starting Date"
        aria-label="Starting Date"
        className="box-rect-input box-date-input"
        value={boxes[1] || ""}
        onChange={(e) => onBoxChange(1, e.target.value)}
        disabled={isViewMode && !canWorkerDates}
      />
      <input
        id={`${idPrefix}-2`}
        data-nav-id={`${idPrefix}-2`}
        type="date"
        title="End Date"
        aria-label="End Date"
        className="box-rect-input box-date-input"
        value={boxes[2] || ""}
        onChange={(e) => onBoxChange(2, e.target.value)}
        disabled={isViewMode && !canWorkerDates}
      />
    </div>
  );

  useEffect(() => {
    if (initialData) {
      setFormData(JSON.parse(JSON.stringify(initialData)));
      setCurrentMode(mode || 'view');
    } else {
      const today = new Date().toISOString().split('T')[0];
      const newOrder = JSON.parse(JSON.stringify(DEFAULT_ORDER_DATA));
      newOrder.order_date = today;
      newOrder.entry_date = today;
      newOrder.order_no = `WO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      setFormData(newOrder);
      setCurrentMode('edit');
    }
    setError('');
    setIsSubmitting(false);
  }, [initialData, isOpen, mode]);

  // =========================================================================
  // Keyboard Navigation: Enter (Next Field) & Arrow Keys (↑ Upar, ↓ Niche, ← → Side)
  // =========================================================================
  const getOrderedNavIds = () => {
    const ids = [
      'order-field-status',
      'order-field-truck_chassis_no',
      'order-field-owner_name',
      'order-field-mobile_number',
      'order-field-order_date',
      'order-field-entry_date',
      'order-field-delivery_date',
      'order-field-shade_no',
      'order-field-condition_text',
    ];

    ORDER_SECTIONS.forEach((sec) => {
      if (sec.isFinishing) {
        sec.items.forEach((item) => {
          ids.push(`box-finishing-${item.key}-0`);
          ids.push(`box-finishing-${item.key}-1`);
          ids.push(`box-finishing-${item.key}-2`);
          ids.push(`finishing-${item.key}`);
        });
      } else {
        ids.push(`box-${sec.key}-0`);
        ids.push(`box-${sec.key}-1`);
        ids.push(`box-${sec.key}-2`);
        sec.items.forEach((item) => {
          ids.push(`${sec.key}-${item.key}`);
          if (item.extraKey) {
            ids.push(`${sec.key}-${item.extraKey}`);
          }
        });
      }
    });

    ids.push('order-field-save_btn');
    return ids;
  };

  const buildVerticalNavMap = (orderedIds) => {
    const map = {
      'order-field-status': {
        down: 'order-field-truck_chassis_no',
      },
      'order-field-truck_chassis_no': {
        up: 'order-field-status',
        down: 'order-field-order_date',
      },
      'order-field-owner_name': {
        up: 'order-field-status',
        down: 'order-field-entry_date',
      },
      'order-field-mobile_number': {
        up: 'order-field-status',
        down: 'order-field-delivery_date',
      },
      'order-field-order_date': {
        up: 'order-field-truck_chassis_no',
        down: 'order-field-shade_no',
      },
      'order-field-entry_date': {
        up: 'order-field-owner_name',
        down: 'order-field-condition_text',
      },
      'order-field-delivery_date': {
        up: 'order-field-mobile_number',
        down: 'order-field-condition_text',
      },
      'order-field-shade_no': {
        up: 'order-field-order_date',
        down: 'box-cabin_work-0',
      },
      'order-field-condition_text': {
        up: 'order-field-entry_date',
        down: 'box-cabin_work-1',
      },
    };

    for (let s = 0; s < ORDER_SECTIONS.length; s++) {
      const sec = ORDER_SECTIONS[s];
      const prevSec = s > 0 ? ORDER_SECTIONS[s - 1] : null;

      if (sec.isFinishing) {
        sec.items.forEach((item, fIdx) => {
          const prevItem = fIdx > 0 ? sec.items[fIdx - 1] : null;
          const nextItem = fIdx < sec.items.length - 1 ? sec.items[fIdx + 1] : null;

          const boxesUpTarget = prevItem
            ? `finishing-${prevItem.key}`
            : (prevSec ? (prevSec.items[prevSec.items.length - 1].extraKey
                ? `${prevSec.key}-${prevSec.items[prevSec.items.length - 1].extraKey}`
                : `${prevSec.key}-${prevSec.items[prevSec.items.length - 1].key}`)
              : 'order-field-condition_text');

          map[`box-finishing-${item.key}-0`] = {
            up: boxesUpTarget,
            down: `finishing-${item.key}`,
          };
          map[`box-finishing-${item.key}-1`] = {
            up: boxesUpTarget,
            down: `finishing-${item.key}`,
          };
          map[`box-finishing-${item.key}-2`] = {
            up: boxesUpTarget,
            down: `finishing-${item.key}`,
          };

          map[`finishing-${item.key}`] = {
            up: `box-finishing-${item.key}-1`,
            down: nextItem ? `box-finishing-${nextItem.key}-0` : 'order-field-save_btn',
          };
        });
      } else {
        const firstItemKey = sec.items[0]?.key;
        const firstItemId = `${sec.key}-${firstItemKey}`;

        let boxesUpTarget = 'order-field-condition_text';
        if (prevSec) {
          if (prevSec.isFinishing) {
            boxesUpTarget = `finishing-${prevSec.items[prevSec.items.length - 1].key}`;
          } else {
            const lastPrevItem = prevSec.items[prevSec.items.length - 1];
            boxesUpTarget = lastPrevItem.extraKey
              ? `${prevSec.key}-${lastPrevItem.extraKey}`
              : `${prevSec.key}-${lastPrevItem.key}`;
          }
        }

        map[`box-${sec.key}-0`] = {
          up: s === 0 ? 'order-field-shade_no' : boxesUpTarget,
          down: firstItemId,
        };
        map[`box-${sec.key}-1`] = {
          up: boxesUpTarget,
          down: firstItemId,
        };
        map[`box-${sec.key}-2`] = {
          up: boxesUpTarget,
          down: firstItemId,
        };

        map[firstItemId] = {
          up: `box-${sec.key}-0`,
        };
      }
    }

    map['order-field-save_btn'] = {
      up: orderedIds[orderedIds.length - 2],
    };

    return map;
  };

  const focusNavElement = (navId) => {
    if (!navId) return false;
    const el = document.querySelector(`[data-nav-id="${navId}"]`) || document.getElementById(navId);
    if (el) {
      el.focus();
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
      if (typeof el.select === 'function' && el.tagName === 'INPUT' && el.type !== 'date') {
        try {
          el.select();
        } catch {}
      }
      return true;
    }
    return false;
  };

  const focusNextField = (currentNavId) => {
    const orderedIds = getOrderedNavIds();
    const currentIdx = orderedIds.indexOf(currentNavId);
    if (currentIdx !== -1 && currentIdx < orderedIds.length - 1) {
      focusNavElement(orderedIds[currentIdx + 1]);
    }
  };

  const isAtStart = (target) => {
    try {
      if (target.tagName === 'SELECT') return true;
      if (target.type === 'date' || target.type === 'number') return true;
      if (typeof target.selectionStart === 'number') {
        return target.selectionStart === 0 && target.selectionEnd === 0;
      }
      return true;
    } catch {
      return true;
    }
  };

  const isAtEnd = (target) => {
    try {
      if (target.tagName === 'SELECT') return true;
      if (target.type === 'date' || target.type === 'number') return true;
      if (typeof target.selectionStart === 'number') {
        const len = (target.value || '').length;
        return target.selectionStart === len && target.selectionEnd === len;
      }
      return true;
    } catch {
      return true;
    }
  };

  const handleKeyDown = (e) => {
    if (isViewMode) return;
    const target = e.target;
    if (!target || !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName)) return;

    const key = e.key;
    if (!['Enter', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(key)) return;

    const navId = target.getAttribute('data-nav-id') || target.id;
    if (!navId) return;

    const orderedIds = getOrderedNavIds();
    const currentIdx = orderedIds.indexOf(navId);
    if (currentIdx === -1) return;

    const verticalMap = buildVerticalNavMap(orderedIds);

    // 1. ENTER KEY: Advance to next field
    if (key === 'Enter') {
      if (navId === 'order-field-save_btn') {
        return; // Allow native form submit on save button
      }
      e.preventDefault();
      if (currentIdx < orderedIds.length - 1) {
        focusNavElement(orderedIds[currentIdx + 1]);
      }
      return;
    }

    // 2. ARROW DOWN: Move vertically down
    if (key === 'ArrowDown') {
      e.preventDefault();
      const customDown = verticalMap[navId]?.down;
      if (customDown) {
        focusNavElement(customDown);
      } else if (currentIdx < orderedIds.length - 1) {
        focusNavElement(orderedIds[currentIdx + 1]);
      }
      return;
    }

    // 3. ARROW UP: Move vertically up
    if (key === 'ArrowUp') {
      e.preventDefault();
      const customUp = verticalMap[navId]?.up;
      if (customUp) {
        focusNavElement(customUp);
      } else if (currentIdx > 0) {
        focusNavElement(orderedIds[currentIdx - 1]);
      }
      return;
    }

    // 4. ARROW RIGHT: Move to next field if cursor is at end
    if (key === 'ArrowRight' && isAtEnd(target)) {
      if (navId === 'order-field-save_btn') return;
      e.preventDefault();
      if (currentIdx < orderedIds.length - 1) {
        focusNavElement(orderedIds[currentIdx + 1]);
      }
      return;
    }

    // 5. ARROW LEFT: Move to previous field if cursor is at start
    if (key === 'ArrowLeft' && isAtStart(target)) {
      if (currentIdx === 0) return;
      e.preventDefault();
      focusNavElement(orderedIds[currentIdx - 1]);
      return;
    }
  };

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
      if (!initialData) {
        const timer = setTimeout(() => {
          focusNavElement('order-field-truck_chassis_no');
        }, 120);
        return () => clearTimeout(timer);
      }
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const isViewMode = currentMode === 'view' && !!initialData;
  const { total, done, percentage } = calculateOrderProgress(formData);

  // Field change handlers
  const handleBasicChange = (field, value) => {
    if (isViewMode) return;
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSectionBoxChange = (sectionKey, boxIndex, value) => {
    if (isViewMode && !canWorkerDates) return;
    const currentBoxes = Array.isArray(formData?.[sectionKey]?.boxes)
      ? [...formData[sectionKey].boxes]
      : ['', '', ''];
    currentBoxes[boxIndex] = value;

    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy[sectionKey]) copy[sectionKey] = { boxes: ['', '', ''], items: {} };
      copy[sectionKey].boxes = currentBoxes;
      return copy;
    });

    if (isViewMode && canWorkerDates && formData.id && onUpdateWorkerDates) {
      onUpdateWorkerDates(sectionKey, null, currentBoxes, formData.id);
    }
  };

  const handleSectionItemChange = (sectionKey, itemKey, field, value) => {
    if (isViewMode && field !== 'done') return;
    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy[sectionKey]) copy[sectionKey] = { boxes: ['', '', ''], items: {} };
      if (!copy[sectionKey].items) copy[sectionKey].items = {};
      if (!copy[sectionKey].items[itemKey]) {
        copy[sectionKey].items[itemKey] = { value: '', done: false };
      }
      copy[sectionKey].items[itemKey][field] = value;
      return copy;
    });
  };

  const handleFinishingItemChange = (itemKey, field, value) => {
    if (isViewMode && field !== 'done') return;
    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy.finishing_work) copy.finishing_work = {};
      if (!copy.finishing_work[itemKey]) {
        copy.finishing_work[itemKey] = { value: '', boxes: ['', '', ''], done: false };
      }
      copy.finishing_work[itemKey][field] = value;
      return copy;
    });
  };

  const handleFinishingBoxChange = (itemKey, boxIndex, value) => {
    if (isViewMode && !canWorkerDates) return;
    const currentBoxes = Array.isArray(formData?.finishing_work?.[itemKey]?.boxes)
      ? [...formData.finishing_work[itemKey].boxes]
      : ['', '', ''];
    currentBoxes[boxIndex] = value;

    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy.finishing_work) copy.finishing_work = {};
      if (!copy.finishing_work[itemKey]) {
        copy.finishing_work[itemKey] = { value: '', boxes: ['', '', ''], done: false };
      }
      copy.finishing_work[itemKey].boxes = currentBoxes;
      return copy;
    });

    if (isViewMode && canWorkerDates && formData.id && onUpdateWorkerDates) {
      onUpdateWorkerDates('finishing_work', itemKey, currentBoxes, formData.id);
    }
  };

  // Dedicated checkbox toggle handler (Interactive in BOTH View Mode & Edit Mode)
  const handleToggleCheckbox = (sectionKey, itemKey, newDone) => {
    // 1. Optimistically update local formData state
    setFormData((prev) => {
      const copy = { ...prev };
      if (sectionKey === 'finishing_work') {
        if (!copy.finishing_work) copy.finishing_work = {};
        if (!copy.finishing_work[itemKey]) {
          copy.finishing_work[itemKey] = { value: '', boxes: ['', '', ''], done: false };
        }
        copy.finishing_work[itemKey].done = newDone;
      } else {
        if (!copy[sectionKey]) copy[sectionKey] = { boxes: ['', '', ''], items: {} };
        if (!copy[sectionKey].items) copy[sectionKey].items = {};
        if (!copy[sectionKey].items[itemKey]) {
          copy[sectionKey].items[itemKey] = { value: '', done: false };
        }
        copy[sectionKey].items[itemKey].done = newDone;
      }
      return copy;
    });

    // 2. Persist to database if order exists
    if (onToggleTask && formData.id) {
      onToggleTask(sectionKey, itemKey, newDone, formData.id);
    }
  };

  const handleSwitchMode = (newMode) => {
    lastModeSwitchRef.current = Date.now();
    setCurrentMode(newMode);
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    // Guard against touch ghost clicks immediately after switching from view to edit
    if (Date.now() - lastModeSwitchRef.current < 600) {
      return;
    }
    if (isViewMode) {
      handleSwitchMode('edit');
      return;
    }

    setError('');

    if (!formData.owner_name?.trim()) {
      setError('गाड़ी मालिक का नाम (Owener Name) आवश्यक है');
      return;
    }
    if (!formData.truck_chassis_no?.trim()) {
      setError('ट्रक / चेसिस नं. (Truck/Chassis No) आवश्यक है');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = batchSiblingCount > 1 ? { ...formData, sync_to_batch: syncToBatch } : formData;
      await onSave(payload);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Error saving work order';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop-luxury luxury-glass-backdrop" onClick={onClose}>
      <div className="modern-order-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* ========================================================
            MODAL HEADER: EXACT SAME LUXURY AUTOMOTIVE STYLING
            ======================================================== */}
        <div className="modern-modal-header">
          <div className="modern-header-left">
            <h3 className="modern-modal-title">
              {initialData ? (isViewMode ? 'View Work Order' : 'Edit Work Order') : 'New Work Order'}
              {formData.order_no && <span className="modern-header-ordno"> ({formData.order_no})</span>}
            </h3>
          </div>

          <div className="modern-header-right" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            {initialData && canEdit && (
              <button
                type="button"
                className="btn-modal-header-edit"
                onClick={() => handleSwitchMode(currentMode === 'view' ? 'edit' : 'view')}
                title={currentMode === 'view' ? 'Edit Details (सब विवरण बदलें)' : 'Switch to View Mode'}
              >
                {currentMode === 'view' ? (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    <span>✏️ Edit Details</span>
                  </>
                ) : (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    <span>👁️ View Mode</span>
                  </>
                )}
              </button>
            )}

            {initialData && canPrint && (
              <button
                type="button"
                className="btn-modal-header-pdf"
                style={{
                  background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.4rem 0.8rem',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(22, 163, 74, 0.3)',
                }}
                onClick={() => {
                  onClose();
                  onViewJobSheet && onViewJobSheet(initialData);
                }}
                title="Open PDF Slips & WhatsApp Sharing"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span>📄 PDF / स्लिप</span>
              </button>
            )}
            <button type="button" className="btn-modern-close" onClick={onClose} aria-label="Close" title="Close">
              ✕
            </button>
          </div>
        </div>

        {error && (
          <div className="modal-error-banner" style={{ margin: '1rem 1.5rem 0' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        {/* ========================================================
            MODAL BODY: EXACT SAME LAYOUT AS ORIGINAL DESIGN
            ======================================================== */}
        <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="modern-modal-form-shell">
          <div className="modern-modal-body-scroll" ref={scrollRef}>
            {/* VEHICLE & OWNER DETAILS */}
            <div className="modern-section-card basic-info-card">
              <div className="modern-card-header-line">
                <div className="card-title-group">
                  <span
                    className="card-num-badge card-num-badge-info"
                    style={{
                      background: '#eff6ff',
                      color: '#2563eb',
                      border: '1px solid #dbeafe',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title="Vehicle & Owner Info"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M10 17h4V5H2v12h3" />
                      <path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1" />
                      <circle cx="7.5" cy="17.5" r="2.5" />
                      <circle cx="17.5" cy="17.5" r="2.5" />
                    </svg>
                  </span>
                  <h4 className="card-heading-title">Vehicle & Owner Information</h4>
                </div>

                <div className="status-selector-wrap">
                  <label className="status-sel-lbl">Status:</label>
                  <select
                    id="order-field-status"
                    data-nav-id="order-field-status"
                    className="modern-select-pill"
                    value={formData.status || 'In Progress'}
                    onChange={(e) => handleBasicChange('status', e.target.value)}
                    disabled={isViewMode}
                  >
                    <option value="Incoming">📥 Incoming</option>
                    <option value="In Progress">⚡ In Progress</option>
                    <option value="Completed">✓ Completed</option>
                    <option value="Cancelled">✕ Cancelled</option>
                  </select>
                </div>
              </div>

              {/* Exact same 3-column input layout */}
              <div className="modern-inputs-grid-3col">
                {/* Truck / Chassis No */}
                <div className="modern-form-field field-chassis-highlight">
                  <label className="field-lbl required">Truck / Chassis No *</label>
                  <div className="input-with-icon">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.2">
                      <path d="M10 17h4V5H2v12h3" />
                      <path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1" />
                      <circle cx="7.5" cy="17.5" r="2.5" />
                      <circle cx="17.5" cy="17.5" r="2.5" />
                    </svg>
                    <input
                      id="order-field-truck_chassis_no"
                      data-nav-id="order-field-truck_chassis_no"
                      type="text"
                      className="modern-input-ctrl chassis-input-text"
                      placeholder="e.g. GJ-01-AB-1234"
                      value={formData.truck_chassis_no || ''}
                      onChange={(e) => handleBasicChange('truck_chassis_no', e.target.value)}
                      readOnly={isViewMode}
                      required
                    />
                  </div>
                </div>

                {/* Owner Name */}
                <div className="modern-form-field">
                  <label className="field-lbl required">Owener Name *</label>
                  <div className="input-with-icon">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <input
                      id="order-field-owner_name"
                      data-nav-id="order-field-owner_name"
                      type="text"
                      className="modern-input-ctrl"
                      placeholder="e.g. Ramesh Patel"
                      value={formData.owner_name || ''}
                      onChange={(e) => handleBasicChange('owner_name', e.target.value)}
                      readOnly={isViewMode}
                      required
                    />
                  </div>
                </div>

                {/* Mobile Number */}
                <div className="modern-form-field">
                  <label className="field-lbl">Mo. Number</label>
                  <div className="input-with-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                    <input
                      id="order-field-mobile_number"
                      data-nav-id="order-field-mobile_number"
                      type="tel"
                      className="modern-input-ctrl"
                      placeholder="e.g. 9876543210"
                      value={formData.mobile_number || ''}
                      onChange={(e) => handleBasicChange('mobile_number', e.target.value)}
                      readOnly={isViewMode}
                    />
                  </div>
                </div>

                {/* Order Date */}
                <div className="modern-form-field">
                  <label className="field-lbl">Order DATE</label>
                  <input
                    id="order-field-order_date"
                    data-nav-id="order-field-order_date"
                    type="date"
                    className="modern-input-ctrl"
                    value={formData.order_date || ''}
                    onChange={(e) => handleBasicChange('order_date', e.target.value)}
                    readOnly={isViewMode}
                    disabled={isViewMode}
                  />
                </div>

                {/* Entry Date */}
                <div className="modern-form-field">
                  <label className="field-lbl">ENTRY DATE</label>
                  <input
                    id="order-field-entry_date"
                    data-nav-id="order-field-entry_date"
                    type="date"
                    className="modern-input-ctrl"
                    value={formData.entry_date || ''}
                    onChange={(e) => handleBasicChange('entry_date', e.target.value)}
                    readOnly={isViewMode}
                    disabled={isViewMode}
                  />
                </div>

                {/* Delivery Date */}
                <div className="modern-form-field">
                  <label className="field-lbl">DELIVERY DATE</label>
                  <input
                    id="order-field-delivery_date"
                    data-nav-id="order-field-delivery_date"
                    type="date"
                    className="modern-input-ctrl"
                    value={formData.delivery_date || ''}
                    onChange={(e) => handleBasicChange('delivery_date', e.target.value)}
                    readOnly={isViewMode}
                    disabled={isViewMode}
                  />
                </div>

                {/* Shade No */}
                <div className="modern-form-field">
                  <label className="field-lbl">Shade No</label>
                  <input
                    id="order-field-shade_no"
                    data-nav-id="order-field-shade_no"
                    type="text"
                    className="modern-input-ctrl"
                    placeholder="e.g. Royal Blue / 402"
                    value={formData.shade_no || ''}
                    onChange={(e) => handleBasicChange('shade_no', e.target.value)}
                    readOnly={isViewMode}
                  />
                </div>

                {/* Condition (Span 2 col) */}
                <div className="modern-form-field field-span-full">
                  <label className="field-lbl">Condison</label>
                  <input
                    id="order-field-condition_text"
                    data-nav-id="order-field-condition_text"
                    type="text"
                    className="modern-input-ctrl"
                    placeholder="e.g. Cabin and body fabrication specifications..."
                    value={formData.condition_text || ''}
                    onChange={(e) => handleBasicChange('condition_text', e.target.value)}
                    readOnly={isViewMode}
                  />
                </div>
              </div>
            </div>

            {/* ========================================================
                ALL WORK SECTIONS: CABIN, INSIDE, BODY, ACCESSORIES, FINISHING, MACHRO
                ======================================================== */}
            {ORDER_SECTIONS.map((sec, secIdx) => {
              if (sec.isFinishing) {
                // Section 6: Finishing Work (COLOR, REDIUM, PAINTING, VAYRING, GLASS)
                const finishingData = formData.finishing_work || {};

                return (
                  <div key={sec.key} className="modern-section-card finishing-section-card">
                    <div className="modern-card-header-line">
                      <div className="card-title-group">
                        <span className="card-num-badge">{secIdx + 1}</span>
                        <div>
                          <h4 className="card-heading-title">
                            {sec.titleHindi} <span className="eng-sub">({sec.titleEnglish})</span>
                          </h4>
                          <span className="card-hint-sub">3 blank boxes & Right (✓) checkoff included</span>
                        </div>
                      </div>
                    </div>

                    <div className="finishing-grid-cards">
                      {sec.items.map((item) => {
                        const itemData = finishingData[item.key] || { value: '', boxes: ['', '', ''], done: false };
                        const isDone = !!itemData.done;
                        const boxes = itemData.boxes || ['', '', ''];

                        return (
                          <div key={item.key} className={`modern-finishing-item-box ${isDone ? 'box-is-done' : ''}`}>
                            <div className="finishing-item-top">
                              <div className="finishing-names">
                                <span className="finishing-hi">{item.label}</span>
                                <span className="finishing-en">({item.subLabel})</span>
                              </div>

                              <div className="finishing-actions-right">
                                {/* 3 Boxes: Worker Name Dropdown, Starting Date, End Date */}
                                {renderThreeBoxes(`box-finishing-${item.key}`, boxes, (idx, val) => handleFinishingBoxChange(item.key, idx, val))}

                                {/* Checkbox (Right ✓) - INTERACTIVE IN BOTH VIEW & EDIT MODES */}
                                <div
                                  className={`modern-checkbox-square ${isDone ? 'checked-green' : ''}`}
                                  onClick={() => handleToggleCheckbox('finishing_work', item.key, !isDone)}
                                  role="button"
                                  tabIndex={0}
                                  title="Touch to mark complete (✓)"
                                >
                                  {isDone ? <span className="check-tick">✓</span> : <span className="empty-box-dot"></span>}
                                </div>
                              </div>
                            </div>

                            <div className="finishing-item-bottom">
                              <OrderComboboxInput
                                id={`finishing-${item.key}`}
                                fieldKey={item.key}
                                fieldLabel={`${item.label} (${item.subLabel})`}
                                value={itemData.value || ''}
                                onChange={(val) => handleFinishingItemChange(item.key, 'value', val)}
                                onNavigateNext={() => focusNextField(`finishing-${item.key}`)}
                                options={item.options || []}
                                placeholder={`यहाँ ${item.label} (${item.subLabel}) लिखें या चुनें...`}
                                readOnly={isViewMode}
                                allowManageOptions={!isViewMode}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              // Regular Sections: Cabin Work (1), Inside Work (2), Body Work (3), Machro (4), Accessories (5)
              const secData = formData[sec.key] || { boxes: ['', '', ''], items: {} };
              const secBoxes = secData.boxes || ['', '', ''];
              const itemsData = secData.items || {};

              return (
                <div key={sec.key} className="modern-section-card">
                  {/* Section Header with 3 Blank Boxes (Exact layout) */}
                  <div className="modern-card-header-line">
                    <div className="card-title-group">
                      <span className="card-num-badge">{secIdx + 1}</span>
                      <div>
                        <h4 className="card-heading-title">
                          {sec.titleHindi} <span className="eng-sub">({sec.titleEnglish})</span>
                        </h4>
                      </div>
                    </div>

                    {/* 3 Boxes: Worker Name Dropdown, Starting Date, End Date */}
                    <div className="three-blank-boxes-container">
                      <span className="boxes-title-hint">Worker / Dates:</span>
                      {renderThreeBoxes(`box-${sec.key}`, secBoxes, (idx, val) => handleSectionBoxChange(sec.key, idx, val))}
                    </div>
                  </div>

                  {/* Section Items Grid (Exact layout) */}
                  <div className="modern-items-list">
                    {sec.items.map((item) => {
                      const itemData = itemsData[item.key] || { value: '', done: false };
                      const isDone = !!itemData.done;

                      return (
                        <div key={item.key} className={`modern-item-row ${isDone ? 'row-is-completed' : ''}`}>
                          {/* Line 1: Label on Left, Checkbox [] on Right */}
                          <div className="item-header-line">
                            <span className="item-hindi-label">
                              {item.label}
                              {item.labelEnglish && <span className="item-en-sub">({item.labelEnglish})</span>}
                            </span>
                            <div
                              className={`modern-checkbox-square ${isDone ? 'checked-green' : ''}`}
                              onClick={() => handleToggleCheckbox(sec.key, item.key, !isDone)}
                              role="button"
                              tabIndex={0}
                              title="Touch to mark complete (✓)"
                            >
                              {isDone ? <span className="check-tick">✓</span> : <span className="empty-box-dot"></span>}
                            </div>
                          </div>

                          {/* Line 2: Empty line with editable Combobox (Type or Select) */}
                          <div className="item-input-wrap">
                            <OrderComboboxInput
                              id={`${sec.key}-${item.key}`}
                              fieldKey={item.key}
                              fieldLabel={`${item.label} ${item.labelEnglish ? `(${item.labelEnglish})` : ''}`}
                              value={itemData.value || ''}
                              onChange={(val) =>
                                handleSectionItemChange(sec.key, item.key, 'value', val)
                              }
                              onNavigateNext={() => focusNextField(`${sec.key}-${item.key}`)}
                              options={item.options || []}
                              placeholder="यहाँ विवरण लिखें या चुनें..."
                              readOnly={isViewMode}
                              allowManageOptions={!isViewMode}
                            />
                          </div>

                          {/* Extra field (Jaali -> Vel) on its own line below */}
                          {item.extraKey && (
                            <div className="item-extra-separate-line">
                              <span className="extra-lbl">
                                {item.extraLabel}
                                {item.extraLabelEnglish && <span className="item-en-sub">({item.extraLabelEnglish})</span>}:
                              </span>
                              <div className="extra-input-full">
                                <OrderComboboxInput
                                  id={`${sec.key}-${item.extraKey}`}
                                  fieldKey={item.extraKey}
                                  fieldLabel={`${item.extraLabel} ${item.extraLabelEnglish ? `(${item.extraLabelEnglish})` : ''}`}
                                  value={itemsData[item.extraKey]?.value || ''}
                                  onChange={(val) =>
                                    handleSectionItemChange(sec.key, item.extraKey, 'value', val)
                                  }
                                  onNavigateNext={() => focusNextField(`${sec.key}-${item.extraKey}`)}
                                  options={item.extraOptions || []}
                                  placeholder="यहाँ वेल का विवरण लिखें या चुनें..."
                                  readOnly={isViewMode}
                                  allowManageOptions={!isViewMode}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* SECTION 7: SIGNATURES & NOTES (Exact layout) */}
            <div className="modern-section-card signatures-card">
              <div className="modern-card-header-line">
                <div className="card-title-group">
                  <span className="card-num-badge">7</span>
                  <h4 className="card-heading-title">
                    हस्ताक्षर <span className="eng-sub">(Signatures)</span>
                  </h4>
                </div>
              </div>

              <div className="modern-signatures-grid">
                <DigitalSignaturePad
                  label="M. D SIGNATURE"
                  value={formData.md_signature || ''}
                  onChange={(val) => handleBasicChange('md_signature', val)}
                  placeholder="Sign here with finger / stylus"
                  typePlaceholder="M.D Name / Signature"
                  readOnly={isViewMode}
                />

                <DigitalSignaturePad
                  label="PARTY OWNER SIGNATURE"
                  value={formData.party_owner_signature || ''}
                  onChange={(val) => handleBasicChange('party_owner_signature', val)}
                  placeholder="Owner sign here with finger"
                  typePlaceholder="Party / Owner Name"
                  readOnly={isViewMode}
                />
              </div>
            </div>
          </div>

          {/* ========================================================
              STICKY BOTTOM ACTION BAR (Save / Edit / Cancel)
              ======================================================== */}
          <div className="modern-modal-sticky-footer no-print">
            <div className="footer-left">
              <button
                type="button"
                className="btn btn-secondary-luxury btn-cancel"
                onClick={onClose}
                disabled={isSubmitting}
              >
                {isViewMode ? 'Close' : 'Cancel'}
              </button>
              {initialData && canPrint && (
                <button
                  type="button"
                  className="btn btn-secondary-luxury"
                  style={{ background: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe', fontWeight: 700 }}
                  onClick={() => {
                    onClose();
                    onViewJobSheet && onViewJobSheet(initialData);
                  }}
                  title="Open Job Sheet / Print PDF Slips"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                  </svg>
                  <span>PDF / स्लिप</span>
                </button>
              )}
            </div>

            <div className="footer-right" style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {!isViewMode && batchSiblingCount > 1 && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    background: syncToBatch ? '#eff6ff' : '#f8fafc',
                    border: `1px solid ${syncToBatch ? '#93c5fd' : '#cbd5e1'}`,
                    color: syncToBatch ? '#1d4ed8' : '#475569',
                    borderRadius: '8px',
                    padding: '0.35rem 0.6rem',
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  title="આ ગ્રુપની બધી ગાડીઓમાં આ જ વિગત સેવ કરો"
                >
                  <input
                    type="checkbox"
                    checked={syncToBatch}
                    onChange={(e) => setSyncToBatch(e.target.checked)}
                    style={{ accentColor: '#2563eb', cursor: 'pointer' }}
                  />
                  <span>બધી {batchSiblingCount} ગાડીમાં સેવ કરો</span>
                </label>
              )}
              {isViewMode ? (
                canEdit ? (
                  <button
                    key="btn-view-edit"
                    type="button"
                    className="btn-modern-save-submit"
                    style={{ background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)' }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSwitchMode('edit');
                    }}
                    title="Edit All Details (सब विवरण एडिट करें)"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    <span>✏️ Edit Details</span>
                  </button>
                ) : null
              ) : (
                <button
                  id="order-field-save_btn"
                  data-nav-id="order-field-save_btn"
                  key="btn-save-submit"
                  type="submit"
                  className="btn-modern-save-submit"
                  disabled={isSubmitting}
                  onClick={(e) => {
                    if (Date.now() - lastModeSwitchRef.current < 600) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                    <polyline points="17 21 17 13 7 13 7 21" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                  </svg>
                  <span>{isSubmitting ? 'Saving...' : initialData ? 'Update Order' : 'Save Work Order'}</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

export default OrderFormModal;
