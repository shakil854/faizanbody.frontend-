import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { quotationService } from '../../services/quotationService';
import { orderService } from '../../services/orderService';
import { truckAccountService } from '../../services/truckAccountService';
import { QuotationCard } from './QuotationCard';
import { QuotationFormModal } from './QuotationFormModal';
import { QuotationPrintContent } from './QuotationPrintContent';
import { sharePdfFile } from '../../utils/pdfGenerator';
import { Snackbar } from '../workers/Snackbar';

export function QuotationsPage({ onBackToHome }) {
  const { isAdmin, canAccessModule, hasPermission } = useAuth();
  const canAccessQuotations = isAdmin || canAccessModule('quotations') || hasPermission('quotations:view');

  // Snackbar Toast Notification State
  const [snackbar, setSnackbar] = useState({ message: '', type: 'info' });
  const showSnackbar = useCallback((message, type = 'info') => {
    setSnackbar({ message, type });
  }, []);

  // If user cannot access quotations, redirect back to home immediately
  useEffect(() => {
    if (!canAccessQuotations && onBackToHome) {
      onBackToHome();
    }
  }, [canAccessQuotations, onBackToHome]);

  // SWR State
  const [quotations, setQuotations] = useState(() => quotationService.getCachedQuotations());
  const [loading, setLoading] = useState(() => quotationService.getCachedQuotations().length === 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('draft');

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingQuotation, setEditingQuotation] = useState(null);
  const [approvingQuotation, setApprovingQuotation] = useState(null);
  const [approveVehicleCount, setApproveVehicleCount] = useState(1);
  const [approveChassisList, setApproveChassisList] = useState(['']);
  const [unapprovingQuotation, setUnapprovingQuotation] = useState(null);
  const [approvingQuoteId, setApprovingQuoteId] = useState(null);
  const [deletingQuotation, setDeletingQuotation] = useState(null);

  // Direct WhatsApp Share (1-tap, pure PDF document)
  const [sharingQuote, setSharingQuote] = useState(null);
  const [sharingQuoteId, setSharingQuoteId] = useState(null);

  const handleDirectWhatsAppShare = useCallback(async (quote) => {
    if (!quote || sharingQuoteId) return;

    try {
      setSharingQuoteId(quote.id);
      setSharingQuote(quote);
      showSnackbar('⏳ Generating Quotation PDF...', 'info');

      // Wait briefly for offscreen element to render in DOM
      await new Promise((r) => setTimeout(r, 150));

      const cleanCustomer = (quote.customer_name || 'Customer').replace(/[^a-zA-Z0-9_-]/g, '_');
      const cleanNo = (quote.quotation_no || 'Quote').replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `FaizanBody_Quotation_${cleanNo}_${cleanCustomer}.pdf`;

      const res = await sharePdfFile({
        elementId: 'quotation-direct-share-element',
        fileName,
      });

      if (res?.success) {
        showSnackbar('✓ Quotation PDF shared successfully!', 'success');
      }
    } catch (err) {
      console.error('Direct WhatsApp PDF share failed:', err);
      showSnackbar('⚠️ PDF generate karva ma error aavi. Farithi try karo.', 'error');
    } finally {
      setSharingQuoteId(null);
      setSharingQuote(null);
    }
  }, [sharingQuoteId, showSnackbar]);

  // Fetch quotations
  const fetchQuotations = useCallback(
    async ({ force = false } = {}) => {
      if (!canAccessQuotations) return;
      if (quotationService.getCachedQuotations().length === 0) {
        setLoading(true);
      }
      try {
        const res = await quotationService.getQuotations({}, { forceRefresh: force });
        if (res?.data) {
          setQuotations(res.data);
        }
      } catch (err) {
        console.error('Error fetching quotations:', err);
        showSnackbar('Failed to load quotations from server', 'error');
      } finally {
        setLoading(false);
      }
    },
    [canAccessQuotations, showSnackbar]
  );

  useEffect(() => {
    if (!canAccessQuotations) return;
    const unsubscribe = quotationService.subscribe((updatedList) => {
      setQuotations(updatedList);
      setLoading(false);
    });
    fetchQuotations();
    return () => unsubscribe();
  }, [canAccessQuotations, fetchQuotations]);

  // Save Quotation (Create or Update)
  const handleSaveQuotation = async (formData, id) => {
    try {
      if (id) {
        await quotationService.updateQuotation(id, formData);
        showSnackbar(`Quotation #${formData.quotation_no} updated successfully!`, 'success');
      } else {
        await quotationService.createQuotation(formData);
        showSnackbar(`New quotation #${formData.quotation_no} created successfully!`, 'success');
      }
      setIsFormOpen(false);
      setEditingQuotation(null);
      fetchQuotations({ force: true });
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Error saving quotation';
      showSnackbar(msg, 'error');
      throw err;
    }
  };

  // Delete Quotation
  const handleConfirmDelete = async () => {
    if (!deletingQuotation) return;
    try {
      await quotationService.deleteQuotation(deletingQuotation.id);
      showSnackbar(`Quotation #${deletingQuotation.quotation_no} deleted`, 'info');
      setDeletingQuotation(null);
      fetchQuotations({ force: true });
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'Error deleting quotation', 'error');
    }
  };

  const openApproveModal = (quote) => {
    setApprovingQuotation(quote);
    setApproveVehicleCount(1);
    setApproveChassisList([quote?.truck_chassis_no || '']);
  };

  const handleApproveCountChange = (rawVal) => {
    const next = Math.max(1, Math.min(50, Math.floor(Number(rawVal) || 1)));
    setApproveVehicleCount(next);
    setApproveChassisList((prev) =>
      Array.from({ length: next }, (_, idx) => {
        if (prev[idx] !== undefined) return prev[idx];
        return idx === 0 ? approvingQuotation?.truck_chassis_no || '' : '';
      })
    );
  };

  // Admin Approve Quotation -> creates N Incoming Orders + Truck Account (or reuses existing Truck Account) + combined Udhar entry
  const handleConfirmApprove = async () => {
    if (!approvingQuotation) return;
    try {
      setApprovingQuoteId(approvingQuotation.id);
      const count = Math.max(1, Math.min(50, Math.floor(Number(approveVehicleCount) || 1)));
      const chassisNumbers = approveChassisList
        .slice(0, count)
        .map((c) => String(c || '').trim());

      const res = await quotationService.approveQuotation(approvingQuotation.id, {
        vehicleCount: count,
        chassisNumbers,
      });
      orderService.getOrders({}, { forceRefresh: true }).catch(() => {});
      truckAccountService.getAccounts({}, { forceRefresh: true }).catch(() => {});
      const reused = res?.data?.reusedExistingTruckAccount;
      showSnackbar(
        reused
          ? `✅ Quotation #${approvingQuotation.quotation_no} Approved! ${count} Incoming Order(s) બની ગયા અને જૂના Truck Account માં કુલ ઉધાર એન્ટ્રી ઉમેરાઈ ગઈ.`
          : `✅ Quotation #${approvingQuotation.quotation_no} Approved! ${count} Incoming Order(s) અને નવું Truck Account (કુલ ઉધાર) બની ગયા છે.`,
        'success'
      );
      setApprovingQuotation(null);
      fetchQuotations({ force: true });
    } catch (err) {
      showSnackbar(err.response?.data?.message || err.message || 'Error approving quotation', 'error');
    } finally {
      setApprovingQuoteId(null);
    }
  };

  // Admin Unapprove Quotation -> reverts to Draft and rolls back auto-created Order & Truck Udhar entry
  const handleConfirmUnapprove = async () => {
    if (!unapprovingQuotation) return;
    try {
      setApprovingQuoteId(unapprovingQuotation.id);
      await quotationService.unapproveQuotation(unapprovingQuotation.id);
      orderService.getOrders({}, { forceRefresh: true }).catch(() => {});
      truckAccountService.getAccounts({}, { forceRefresh: true }).catch(() => {});
      showSnackbar(
        `↩ Quotation #${unapprovingQuotation.quotation_no} Unapproved! Linked Order અને ટ્રક ઉધાર એન્ટ્રી રદ થઈ ગઈ.`,
        'info'
      );
      setUnapprovingQuotation(null);
      fetchQuotations({ force: true });
    } catch (err) {
      showSnackbar(err.response?.data?.message || err.message || 'Error unapproving quotation', 'error');
    } finally {
      setApprovingQuoteId(null);
    }
  };

  // Filtered & Searched List
  const filteredQuotations = useMemo(() => {
    let result = [...quotations];

    if (statusFilter !== 'all') {
      result = result.filter((q) => (q.status || 'Draft').toLowerCase() === statusFilter.toLowerCase());
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (it) =>
          it.quotation_no?.toLowerCase().includes(q) ||
          it.customer_name?.toLowerCase().includes(q) ||
          it.mobile_number?.includes(q) ||
          it.truck_chassis_no?.toLowerCase().includes(q) ||
          it.notes?.toLowerCase().includes(q) ||
          (Array.isArray(it.items) && it.items.some((row) => row.name?.toLowerCase().includes(q)))
      );
    }

    return result;
  }, [quotations, statusFilter, searchQuery]);

  // Stats calculation
  const totalCount = quotations.length;
  const draftCount = quotations.filter((q) => (q.status || 'Draft') === 'Draft').length;
  const approvedCount = quotations.filter((q) => q.status === 'Approved').length;

  if (!canAccessQuotations) {
    return (
      <div className="workers-page-shell">
        <main className="android-body" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
          <h3>Access Denied (अनुमति नहीं है)</h3>
          <p style={{ color: '#64748b' }}>You do not have permission to view Quotations. Please ask Admin.</p>
          <button type="button" className="btn btn-primary btn-empty-cta" onClick={onBackToHome}>
            Back to Home
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="workers-page-shell">
      <main className="android-body">
        {/* Top Search Bar */}
        <div className="search-pill-container luxury-search-wrap">
          <div className="search-pill-box">
            <span className="search-pill-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="search-pill-input"
              placeholder="Search by customer, quote #, chassis, item..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search quotations"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-pill-clear"
                onClick={() => setSearchQuery('')}
                title="Clear search"
                aria-label="Clear search"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Compact Status Counter & Filter Strip (3 clean filter chips) */}
        <div className="orders-top-counter-strip">
          <button
            type="button"
            className={`orders-counter-chip chip-incoming ${statusFilter === 'draft' ? 'active' : ''}`}
            onClick={() => setStatusFilter('draft')}
            title="Draft quotations"
          >
            <span className="counter-chip-dot dot-incoming"></span>
            <span className="counter-chip-label">Draft</span>
            <span className="counter-chip-badge badge-incoming">{draftCount}</span>
          </button>

          <button
            type="button"
            className={`orders-counter-chip chip-process ${statusFilter === 'approved' ? 'active' : ''}`}
            onClick={() => setStatusFilter(statusFilter === 'approved' ? 'draft' : 'approved')}
            title="Approved quotations"
          >
            <span className="counter-chip-dot dot-completed"></span>
            <span className="counter-chip-label">Approved</span>
            <span className="counter-chip-badge badge-process">{approvedCount}</span>
          </button>

          <button
            type="button"
            className={`orders-counter-chip ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
            title="All quotations"
          >
            <span className="counter-chip-dot dot-all"></span>
            <span className="counter-chip-label">Total</span>
            <span className="counter-chip-badge">{totalCount}</span>
          </button>
        </div>

        {/* Quotations List Content */}
        <div className="workers-list-wrapper">
          {loading && quotations.length === 0 ? (
            <div className="loading-state-container">
              <div className="splash-pulse-bar"></div>
              <p className="loading-text">Loading quotations...</p>
            </div>
          ) : filteredQuotations.length === 0 ? (
            <div className="empty-workers-state">
              <div className="empty-luxury-illustration">
                <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="32" cy="32" r="30" fill="#fffbeb" stroke="#fde68a" strokeWidth="1.5" />
                  <path d="M22 16h20a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V20a4 4 0 0 1 4-4z" fill="#fef3c7" stroke="#d97706" strokeWidth="2" />
                  <line x1="24" y1="24" x2="36" y2="24" stroke="#d97706" strokeWidth="2" strokeLinecap="round" />
                  <line x1="24" y1="30" x2="36" y2="30" stroke="#d97706" strokeWidth="2" strokeLinecap="round" />
                  <line x1="24" y1="36" x2="32" y2="36" stroke="#d97706" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </div>
              <h3>{searchQuery ? 'No matching quotations' : 'No Quotations Yet'}</h3>
              <p>
                {searchQuery
                  ? `No quotes found matching "${searchQuery}". Try clearing search.`
                  : 'Create your first Quotation / Estimate with items, 2-option rates (4mm/5mm), and instant discounts!'}
              </p>
              {(isAdmin || hasPermission('quotations:create')) && (
                <button
                  type="button"
                  className="btn btn-primary btn-empty-cta"
                  onClick={() => {
                    setEditingQuotation(null);
                    setIsFormOpen(true);
                  }}
                >
                  + Create Quotation (નવો કોટેશન)
                </button>
              )}
            </div>
          ) : (
            <div className="workers-grid">
              {filteredQuotations.map((quote) => (
                <QuotationCard
                  key={quote.id}
                  quotation={quote}
                  onOpenEdit={(q) => {
                    setEditingQuotation(q);
                    setIsFormOpen(true);
                  }}
                  onDirectWhatsAppShare={handleDirectWhatsAppShare}
                  isSharing={sharingQuoteId === quote.id}
                  onDelete={(q) => setDeletingQuotation(q)}
                  onApprove={openApproveModal}
                  onUnapprove={(q) => setUnapprovingQuotation(q)}
                  isApproving={approvingQuoteId === quote.id}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Floating Action Button (FAB) matching Faizan Body Luxury Standard */}
      {(isAdmin || hasPermission('quotations:create')) && (
        <button
          type="button"
          className="android-fab luxury-fab quotation-fab"
          onClick={() => {
            setEditingQuotation(null);
            setIsFormOpen(true);
          }}
          title="Create New Quotation"
          aria-label="Create New Quotation"
        >
          <span className="fab-plus-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </span>
          <span className="fab-label">New Quote</span>
        </button>
      )}

      {/* 1. Quotation Form Modal */}
      <QuotationFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingQuotation(null);
        }}
        initialData={editingQuotation}
        onSave={handleSaveQuotation}
      />

      {/* 3. Delete Confirmation Dialog */}
      {deletingQuotation && (
        <div className="modal-backdrop-luxury luxury-glass-backdrop" onClick={() => setDeletingQuotation(null)}>
          <div className="modern-order-modal-card" style={{ maxWidth: '440px', padding: '1.5rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>⚠️</div>
            <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.2rem', fontWeight: 800 }}>Delete Quotation?</h4>
            <p style={{ color: '#64748b', fontSize: '0.9rem', margin: '0 0 1.5rem' }}>
              Are you sure you want to delete quotation <strong>#{deletingQuotation.quotation_no}</strong> for <strong>{deletingQuotation.customer_name}</strong>?
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary-luxury"
                onClick={() => setDeletingQuotation(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger-luxury"
                onClick={handleConfirmDelete}
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Admin Approve Confirmation Dialog */}
      {approvingQuotation && (() => {
        const unitPrice = Number(approvingQuotation.final_price || 0);
        const totalUdhar = Math.round(unitPrice * approveVehicleCount * 100) / 100;
        return (
          <div className="modal-backdrop-luxury luxury-glass-backdrop" onClick={() => !approvingQuoteId && setApprovingQuotation(null)}>
            <div className="modern-order-modal-card" style={{ maxWidth: '480px', padding: '1.5rem', textAlign: 'center', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ fontSize: '2.2rem', marginBottom: '0.4rem' }}>✅</div>
              <h4 style={{ margin: '0 0 0.35rem', fontSize: '1.15rem', fontWeight: 800 }}>
                Approve Quotation #{approvingQuotation.quotation_no}?
              </h4>
              <p style={{ color: '#475569', fontSize: '0.85rem', margin: '0 0 0.9rem', lineHeight: 1.45 }}>
                <strong>{approvingQuotation.customer_name}</strong> ({approvingQuotation.mobile_number || 'No Mobile'})
              </p>

              {/* Multi-Truck Count Selector */}
              <div style={{ textAlign: 'left', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '0.85rem', marginBottom: '0.9rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.6rem' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                    🚛 કેટલી ગાડી છે? (Trucks)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <button
                      type="button"
                      onClick={() => handleApproveCountChange(approveVehicleCount - 1)}
                      disabled={Boolean(approvingQuoteId) || approveVehicleCount <= 1}
                      style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 800, cursor: 'pointer' }}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={approveVehicleCount}
                      onChange={(e) => handleApproveCountChange(e.target.value)}
                      disabled={Boolean(approvingQuoteId)}
                      style={{ width: '54px', height: '32px', textAlign: 'center', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 800, fontSize: '0.95rem' }}
                    />
                    <button
                      type="button"
                      onClick={() => handleApproveCountChange(approveVehicleCount + 1)}
                      disabled={Boolean(approvingQuoteId) || approveVehicleCount >= 50}
                      style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 800, cursor: 'pointer' }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Quick Count Chips */}
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                  {[1, 2, 3, 4, 5].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => handleApproveCountChange(cnt)}
                      disabled={Boolean(approvingQuoteId)}
                      style={{
                        padding: '0.25rem 0.65rem',
                        borderRadius: '999px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: approveVehicleCount === cnt ? '1px solid #2563eb' : '1px solid #cbd5e1',
                        background: approveVehicleCount === cnt ? '#eff6ff' : '#ffffff',
                        color: approveVehicleCount === cnt ? '#1d4ed8' : '#475569',
                      }}
                    >
                      {cnt} ગાડી
                    </button>
                  ))}
                </div>

                {/* Per-Truck Chassis Number Inputs */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '170px', overflowY: 'auto' }}>
                  {Array.from({ length: approveVehicleCount }, (_, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', minWidth: '58px' }}>
                        ગાડી #{idx + 1}
                      </span>
                      <input
                        type="text"
                        placeholder={`ચેસીસ નંબર (ગાડી ${idx + 1})`}
                        value={approveChassisList[idx] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setApproveChassisList((prev) => {
                            const copy = [...prev];
                            copy[idx] = val;
                            return copy;
                          });
                        }}
                        disabled={Boolean(approvingQuoteId)}
                        style={{
                          flex: 1,
                          padding: '0.42rem 0.65rem',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          fontSize: '0.84rem',
                          background: '#ffffff',
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ textAlign: 'left', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '0.75rem 0.9rem', fontSize: '0.82rem', color: '#166534', marginBottom: '1.15rem', lineHeight: 1.6 }}>
                <div>
                  1️⃣ <strong>{approveVehicleCount} Incoming Work Order{approveVehicleCount > 1 ? 's' : ''}</strong> બની જશે (નામ, મોબાઈલ, તારીખ અને દરેક ગાડીનો ચેસીસ નં. સાથે)
                </div>
                <div>
                  2️⃣ <strong>Truck Account</strong> ({approvingQuotation.customer_name}) — જો પહેલેથી ખાતું હશે તો તેમાં જ, નહીંતર નવું ખાતું બની જશે
                </div>
                <div>
                  3️⃣ ખાતામાં <strong>₹{totalUdhar.toLocaleString('en-IN')}</strong>
                  {approveVehicleCount > 1 && ` (₹${unitPrice.toLocaleString('en-IN')} × ${approveVehicleCount} ગાડી)`} ની <strong>ઉધાર (Udhar)</strong> એન્ટ્રી પડી જશે
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn btn-secondary-luxury"
                  onClick={() => setApprovingQuotation(null)}
                  disabled={Boolean(approvingQuoteId)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{
                    background: '#16a34a',
                    color: '#ffffff',
                    fontWeight: 800,
                    borderRadius: '10px',
                    padding: '0.55rem 1.25rem',
                    border: 'none',
                    cursor: approvingQuoteId ? 'wait' : 'pointer',
                  }}
                  onClick={handleConfirmApprove}
                  disabled={Boolean(approvingQuoteId)}
                >
                  {approvingQuoteId
                    ? 'Approving...'
                    : `✓ Approve (${approveVehicleCount} ગાડી)`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 5. Admin Unapprove Confirmation Dialog */}
      {unapprovingQuotation && (
        <div className="modal-backdrop-luxury luxury-glass-backdrop" onClick={() => !approvingQuoteId && setUnapprovingQuotation(null)}>
          <div className="modern-order-modal-card" style={{ maxWidth: '460px', padding: '1.5rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.6rem' }}>↩️</div>
            <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', fontWeight: 800 }}>
              Unapprove Quotation #{unapprovingQuotation.quotation_no}?
            </h4>
            <p style={{ color: '#475569', fontSize: '0.86rem', margin: '0 0 1rem', lineHeight: 1.5 }}>
              <strong>{unapprovingQuotation.customer_name}</strong> નું કોટેશન Unapprove કરવાથી:
            </p>
            <div style={{ textAlign: 'left', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '0.75rem 0.9rem', fontSize: '0.82rem', color: '#9a3412', marginBottom: '1.25rem', lineHeight: 1.6 }}>
              <div>1️⃣ કોટેશન પાછું <strong>Draft</strong> સ્ટેટસમાં આવી જશે</div>
              <div>2️⃣ Approve વખતે બનેલ <strong>Incoming Order</strong> પાછો હટી જશે</div>
              <div>3️⃣ Truck ખાતામાં પડેલ <strong>ઉધાર એન્ટ્રી</strong> હટી જશે (જો જૂનું ખાતું હશે તો તે સુરક્ષિત રહેશે)</div>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary-luxury"
                onClick={() => setUnapprovingQuotation(null)}
                disabled={Boolean(approvingQuoteId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                style={{
                  background: '#ea580c',
                  color: '#ffffff',
                  fontWeight: 800,
                  borderRadius: '10px',
                  padding: '0.55rem 1.25rem',
                  border: 'none',
                  cursor: approvingQuoteId ? 'wait' : 'pointer',
                }}
                onClick={handleConfirmUnapprove}
                disabled={Boolean(approvingQuoteId)}
              >
                {approvingQuoteId ? 'Reverting...' : '↩ Yes, Unapprove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden off-screen render container for 1-tap direct WhatsApp PDF sharing */}
      <div
        style={{
          position: 'fixed',
          top: '-99999px',
          left: '-99999px',
          width: '720px',
          pointerEvents: 'none',
          zIndex: -9999,
        }}
      >
        {sharingQuote && (
          <div id="quotation-direct-share-element" className="quotation-print-paper printable-slip">
            <QuotationPrintContent quotation={sharingQuote} isCustomerView={true} />
          </div>
        )}
      </div>

      {/* Snackbar Toast */}
      <Snackbar
        message={snackbar.message}
        type={snackbar.type}
        onClose={() => setSnackbar({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default QuotationsPage;
