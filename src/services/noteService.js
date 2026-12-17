import axiosInstance from '../api/axiosInstance';
import { ENDPOINTS } from '../api/endpoints';

const CACHE_KEY = 'faizanbody_notes_cache';

let listeners = [];
function notifyListeners(data) {
  listeners.forEach((cb) => {
    try {
      cb(data);
    } catch {
      // ignore listener errors
    }
  });
}

export const noteService = {
  getCachedNotes() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  setCachedNotes(list) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(list || []));
    } catch {
      // ignore storage quota errors
    }
    notifyListeners(list || []);
  },

  subscribe(cb) {
    listeners.push(cb);
    return () => {
      listeners = listeners.filter((l) => l !== cb);
    };
  },

  async getNotes() {
    const res = await axiosInstance.get(ENDPOINTS.NOTES);
    const list = res.data?.data || [];
    this.setCachedNotes(list);
    return list;
  },

  async createNote(payload) {
    const res = await axiosInstance.post(ENDPOINTS.NOTES, payload);
    const created = res.data?.data;
    if (created) {
      const updated = [created, ...this.getCachedNotes()];
      this.setCachedNotes(updated);
    }
    return created;
  },

  async updateNote(id, payload) {
    const res = await axiosInstance.put(ENDPOINTS.NOTE_DETAIL(id), payload);
    const updatedNote = res.data?.data;
    if (updatedNote) {
      const updated = this.getCachedNotes().map((n) => (n.id === id ? updatedNote : n));
      this.setCachedNotes(updated);
    }
    return updatedNote;
  },

  async deleteNote(id) {
    const res = await axiosInstance.delete(ENDPOINTS.NOTE_DETAIL(id));
    const updated = this.getCachedNotes().filter((n) => n.id !== id);
    this.setCachedNotes(updated);
    return res.data;
  },
};

export default noteService;

