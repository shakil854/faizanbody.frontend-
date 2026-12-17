import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { noteService } from '../../services/noteService';
import { useAuth } from '../../context/AuthContext';
import { Snackbar } from '../workers/Snackbar';
import './NotesPage.css';

const NOTE_COLORS = [
  { id: 'default', label: 'White', bg: '#ffffff', border: '#e2e8f0', accent: '#64748b' },
  { id: 'yellow', label: 'Yellow', bg: '#fefce8', border: '#fde047', accent: '#ca8a04' },
  { id: 'blue', label: 'Blue', bg: '#eff6ff', border: '#93c5fd', accent: '#2563eb' },
  { id: 'green', label: 'Green', bg: '#f0fdf4', border: '#86efac', accent: '#16a34a' },
  { id: 'pink', label: 'Pink', bg: '#fdf2f8', border: '#f9a8d4', accent: '#db2777' },
];

function getColorTheme(colorId) {
  return NOTE_COLORS.find((c) => c.id === colorId) || NOTE_COLORS[0];
}

function formatNoteDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(dateStr);
  }
}

export function NotesPage({ onBackToHome }) {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('notes:create');
  const canEdit = hasPermission('notes:edit');
  const canDelete = hasPermission('notes:delete');

  const [notes, setNotes] = useState(() => noteService.getCachedNotes());
  const [loading, setLoading] = useState(() => noteService.getCachedNotes().length === 0);
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState('default');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation
  const [deletingNote, setDeletingNote] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [snackbar, setSnackbar] = useState({ message: '', type: 'info' });
  const showSnackbar = useCallback((message, type = 'info') => {
    setSnackbar({ message, type });
  }, []);

  const fetchNotes = useCallback(async () => {
    try {
      const list = await noteService.getNotes();
      setNotes(list);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'Failed to load notes', 'error');
    } finally {
      setLoading(false);
    }
  }, [showSnackbar]);

  useEffect(() => {
    const unsub = noteService.subscribe((updated) => setNotes(updated));
    fetchNotes();
    return () => unsub();
  }, [fetchNotes]);

  const sortedAndFilteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = (notes || []).filter((n) => {
      if (!q) return true;
      return (
        (n.title && n.title.toLowerCase().includes(q)) ||
        (n.content && n.content.toLowerCase().includes(q))
      );
    });

    return [...filtered].sort((a, b) => {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
        return a.is_pinned ? -1 : 1;
      }
      return new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0);
    });
  }, [notes, searchQuery]);

  const openCreateModal = () => {
    setEditingNote(null);
    setTitle('');
    setContent('');
    setColor('default');
    setIsPinned(false);
    setFormError('');
    setIsModalOpen(true);
  };

  const openEditModal = (note) => {
    setEditingNote(note);
    setTitle(note.title || '');
    setContent(note.content || '');
    setColor(note.color || 'default');
    setIsPinned(Boolean(note.is_pinned));
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!content.trim()) {
      setFormError('Please write something in the note before saving.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editingNote) {
        await noteService.updateNote(editingNote.id, {
          title: title.trim(),
          content: content.trim(),
          color,
          is_pinned: isPinned,
        });
        showSnackbar('Note updated successfully!', 'success');
      } else {
        await noteService.createNote({
          title: title.trim(),
          content: content.trim(),
          color,
          is_pinned: isPinned,
        });
        showSnackbar('Note saved!', 'success');
      }
      setIsModalOpen(false);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save note');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (note) => {
    if (!canEdit) return;
    try {
      await noteService.updateNote(note.id, { is_pinned: !note.is_pinned });
      showSnackbar(note.is_pinned ? 'Note unpinned' : 'Note pinned to top', 'info');
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'Could not update pin', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingNote) return;
    setIsDeleting(true);
    try {
      await noteService.deleteNote(deletingNote.id);
      showSnackbar('Note deleted.', 'info');
      setDeletingNote(null);
    } catch (err) {
      showSnackbar(err.response?.data?.message || 'Failed to delete note', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="notes-page">
      <div className="notes-header-bar">
        <div className="notes-header-left">
          <button type="button" className="notes-back-btn" onClick={onBackToHome}>
            ← Back
          </button>
          <div>
            <h2 className="notes-page-title">📝 Notes & Reminders</h2>
            <p className="notes-page-sub">{notes.length} saved notes</p>
          </div>
        </div>

        {canCreate && (
          <button type="button" className="notes-add-btn" onClick={openCreateModal}>
            + New Note
          </button>
        )}
      </div>

      <div className="notes-search-wrap">
        <input
          type="text"
          className="notes-search-input"
          placeholder="Search notes by title or text..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="notes-search-clear"
            onClick={() => setSearchQuery('')}
            title="Clear search"
          >
            ✕
          </button>
        )}
      </div>

      {loading ? (
        <div className="notes-empty-state">Loading notes...</div>
      ) : sortedAndFilteredNotes.length === 0 ? (
        <div className="notes-empty-state">
          <div style={{ fontSize: '2.2rem', marginBottom: '0.4rem' }}>📝</div>
          <h3 style={{ margin: '0 0 0.3rem', color: '#1e293b' }}>
            {searchQuery ? 'No matching notes found' : 'No notes yet'}
          </h3>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.88rem' }}>
            {searchQuery
              ? 'Try searching with a different word.'
              : canCreate
              ? 'Tap "+ New Note" to write and save your first note.'
              : 'No notes have been saved yet.'}
          </p>
        </div>
      ) : (
        <div className="notes-grid">
          {sortedAndFilteredNotes.map((note) => {
            const theme = getColorTheme(note.color);
            return (
              <div
                key={note.id}
                className="note-card"
                style={{
                  backgroundColor: theme.bg,
                  borderColor: theme.border,
                  borderTop: `4px solid ${theme.accent}`,
                }}
              >
                <div className="note-card-top">
                  <div className="note-card-title-row">
                    {note.is_pinned && (
                      <span className="note-pin-badge" title="Pinned">
                        📌 Pinned
                      </span>
                    )}
                    <h4 className="note-card-title">
                      {note.title || 'Untitled Note'}
                    </h4>
                  </div>

                  <div className="note-card-actions">
                    {canEdit && (
                      <button
                        type="button"
                        className="note-icon-btn"
                        onClick={() => handleTogglePin(note)}
                        title={note.is_pinned ? 'Unpin Note' : 'Pin Note'}
                      >
                        {note.is_pinned ? '📍' : '📌'}
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        className="note-icon-btn"
                        onClick={() => openEditModal(note)}
                        title="Edit Note"
                      >
                        ✏️
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="note-icon-btn note-delete-btn"
                        onClick={() => setDeletingNote(note)}
                        title="Delete Note"
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>

                <div className="note-card-content">{note.content}</div>

                <div className="note-card-footer">
                  <span>{note.created_by_name ? `By ${note.created_by_name}` : ''}</span>
                  <span>{formatNoteDate(note.updated_at || note.created_at)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Note Modal */}
      {isModalOpen && (
        <div className="notes-modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="notes-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="notes-modal-header">
              <h3 style={{ margin: 0 }}>{editingNote ? '✏️ Edit Note' : '📝 New Note'}</h3>
              <button
                type="button"
                className="notes-modal-close"
                onClick={() => setIsModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="notes-modal-form">
              <div>
                <label className="notes-label">Title (Optional)</label>
                <input
                  type="text"
                  className="notes-input"
                  placeholder="e.g. Steel order reminder, Party follow-up..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                />
              </div>

              <div>
                <label className="notes-label">Note *</label>
                <textarea
                  className="notes-textarea"
                  rows={6}
                  placeholder="Write your note here..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="notes-options-row">
                <div>
                  <label className="notes-label">Color Tag</label>
                  <div className="notes-color-pills">
                    {NOTE_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setColor(c.id)}
                        className={`notes-color-dot ${color === c.id ? 'selected' : ''}`}
                        style={{ backgroundColor: c.bg, borderColor: c.accent }}
                        title={c.label}
                      />
                    ))}
                  </div>
                </div>

                <label className="notes-pin-toggle">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                  />
                  <span>📌 Pin to top</span>
                </label>
              </div>

              {formError && <div className="notes-form-error">⚠️ {formError}</div>}

              <div className="notes-modal-actions">
                <button
                  type="button"
                  className="notes-btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="notes-btn-primary"
                  disabled={saving}
                >
                  {saving ? 'Saving...' : editingNote ? 'Update Note' : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingNote && (
        <div className="notes-modal-backdrop" onClick={() => setDeletingNote(null)}>
          <div className="notes-modal-card notes-delete-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 0.5rem', color: '#dc2626' }}>Delete Note?</h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.9rem', color: '#475569' }}>
              Are you sure you want to delete{' '}
              <strong>{deletingNote.title || 'this note'}</strong>? This cannot be undone.
            </p>
            <div className="notes-modal-actions">
              <button
                type="button"
                className="notes-btn-secondary"
                onClick={() => setDeletingNote(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="notes-btn-danger"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Snackbar
        message={snackbar.message}
        type={snackbar.type}
        onClose={() => setSnackbar({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default NotesPage;

