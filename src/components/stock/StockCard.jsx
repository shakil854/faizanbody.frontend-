import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { DeleteActionButton } from '../common/DeleteActionButton';
import { getStockPhotoUrl } from '../../services/stockService';

export const StockCard = React.memo(function StockCard({
  item,
  isAdmin,
  canEdit = isAdmin,
  canDelete = isAdmin,
  canAdjust = true,
  canTransactions = true,
  canOrder = true,
  canViewUnitPrice = true,
  onEdit,
  onDelete,
  onAdjust,
  onViewHistory,
  onOrder,
}) {
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const photoFullUrl = item.photo_url ? getStockPhotoUrl(item.photo_url) : '';
  const isLow = Number(item.quantity) <= Number(item.min_alert_quantity);
  const unitPrice = Number(item.unit_price) || 0;
  const totalValue = (Number(item.quantity) || 0) * unitPrice;
  const formatCurrency = (val) =>
    '₹' + (Number(val) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  return (
    <div className={`stock-item-compact-card ${isLow ? 'is-low-stock' : ''}`}>
      {/* Top Row: Category & Location Tags + Title + Actions */}
      <div className="stock-card-top-row">
        <div className="stock-card-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          {photoFullUrl && (
            <img
              src={photoFullUrl}
              alt={item.name}
              onClick={() => setIsPhotoOpen(true)}
              style={{
                width: '44px',
                height: '44px',
                objectFit: 'cover',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                cursor: 'pointer',
                flexShrink: 0,
              }}
              title="Click to view photo"
            />
          )}
          <div style={{ minWidth: 0 }}>
            <div className="stock-card-badge-line">
              <span className="stock-category-pill">{item.category_name}</span>
              {item.location && (
                <span className="stock-location-pill">📍 {item.location}</span>
              )}
            </div>
            <h4 className="stock-card-title">{item.name}</h4>
          </div>
        </div>

        {/* Compact Action Icons */}
        <div className="stock-card-actions">
          {/* WhatsApp Order Button */}
          {canOrder && (
            <button
              type="button"
              className="stock-mini-btn order"
              onClick={() => onOrder && onOrder(item)}
              title="Order Material on WhatsApp (PDF)"
              aria-label={`Order ${item.name} on WhatsApp`}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
            </button>
          )}

          {canTransactions && (
            <button
              type="button"
              className="stock-mini-btn"
              onClick={() => onViewHistory(item)}
              title="Movement History"
              aria-label="History"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 14 14" />
              </svg>
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              className="stock-mini-btn edit"
              onClick={() => onEdit(item)}
              title="Edit Item"
              aria-label={`Edit ${item.name}`}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
            </button>
          )}

          <DeleteActionButton
            permission="stock:delete"
            module="stock_item"
            entityId={item.id}
            entityLabel={`Stock: ${item.name} (${item.quantity} ${item.unit || ''})`}
            entitySnapshot={{ name: item.name, category_name: item.category_name, quantity: item.quantity, unit: item.unit }}
            onDirectDelete={() => onDelete(item)}
            className="stock-mini-btn delete"
            title="Delete Item"
            requestTitle="Request Admin to Delete Stock Item"
            requestChildren="📩"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </DeleteActionButton>
        </div>
      </div>

      {/* Middle Row: Quantity & Status */}
      <div className="stock-card-qty-row">
        <div className="stock-qty-display">
          <span className="stock-qty-num">{item.quantity}</span>
          <span className="stock-qty-unit">{item.unit}</span>
        </div>

        <div className="stock-status-wrap">
          {isLow ? (
            <span
              className="stock-alert-pill"
              onClick={() => canOrder && onOrder && onOrder(item)}
              style={canOrder ? { cursor: 'pointer' } : {}}
              title={canOrder ? "Click to Order Material on WhatsApp (PDF)" : "Low Stock"}
            >
              <span className="pulse-alert-dot"></span>
              {canOrder ? 'Low Stock (Order 📲)' : 'Low Stock'}
            </span>
          ) : (
            <span className="stock-healthy-pill">
              <span className="pulse-indicator"></span>
              In Stock
            </span>
          )}
          {canViewUnitPrice && (
            unitPrice > 0 ? (
              <>
                <span className="stock-price-tag">₹{unitPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}/{item.unit}</span>
                <span
                  className="stock-price-tag"
                  style={{ background: '#ecfdf5', color: '#047857', borderColor: '#a7f3d0', fontWeight: 700 }}
                >
                  Value: {formatCurrency(totalValue)}
                </span>
              </>
            ) : (
              <span className="stock-price-tag" style={{ color: '#94a3b8' }}>Value: ₹0</span>
            )
          )}
        </div>
      </div>

      {/* Notes / Specs if any */}
      {item.notes && (
        <div className="stock-card-notes" title={item.notes}>
          "{item.notes}"
        </div>
      )}

      {/* Bottom Action Buttons: Clean English Labels */}
      {canAdjust && (
        <div className="stock-card-btn-row">
          <button
            type="button"
            className="stock-btn-in"
            onClick={() => onAdjust(item, 'IN')}
            title="Add Stock (IN)"
          >
            <span className="btn-sign">+</span> Stock IN
          </button>
          <button
            type="button"
            className="stock-btn-out"
            onClick={() => onAdjust(item, 'OUT')}
            title="Use Stock (OUT)"
          >
            <span className="btn-sign">-</span> Stock OUT
          </button>
        </div>
      )}

      {isPhotoOpen &&
        photoFullUrl &&
        createPortal(
          <div
            className="order-photo-lightbox"
            onClick={() => setIsPhotoOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 100000,
              background: 'rgba(0,0,0,0.88)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <button
              type="button"
              className="lightbox-close"
              onClick={() => setIsPhotoOpen(false)}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: '#ffffff',
                color: '#0f172a',
                border: 'none',
                borderRadius: '999px',
                width: '36px',
                height: '36px',
                fontSize: '1.1rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
            <img
              src={photoFullUrl}
              alt={item.name}
              onClick={(e) => e.stopPropagation()}
              style={{ maxWidth: '94vw', maxHeight: '88vh', borderRadius: '10px', objectFit: 'contain' }}
            />
          </div>,
          document.body
        )}
    </div>
  );
});

export default StockCard;
