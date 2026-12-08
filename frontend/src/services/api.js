// Strict Zero-Storage In-Memory Token Manager
// Absolutely NO localStorage, sessionStorage, or credential cookies
let _inMemoryToken = null;

export const setAuthToken = (token) => {
  _inMemoryToken = token;
};

export const getAuthToken = () => {
  return _inMemoryToken;
};

export const clearAuthToken = () => {
  _inMemoryToken = null;
};

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const request = async (endpoint, options = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
};

// 1. Step 1: User ID and Password
export const apiLoginStep1 = async (userId, password) => {
  return request('/api/auth/login-step1', {
    method: 'POST',
    body: JSON.stringify({ userId, password }),
  });
};

// 2. Step 2: 4-digit PIN Gate
export const apiLoginStep2 = async (partialToken, pin) => {
  return request('/api/auth/login-step2', {
    method: 'POST',
    body: JSON.stringify({ partialToken, pin }),
  });
};

// 3. User Profile
export const apiGetProfile = async () => {
  return request('/api/auth/profile');
};

export const apiUpdateProfile = async (profileData) => {
  return request('/api/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(profileData),
  });
};

// 4. Fetch Messages
export const apiGetMessages = async (limit = 100, search = '', before = null) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (search.trim()) params.set('search', search.trim());
  if (before?.createdAt && before?.id) {
    params.set('before', before.createdAt);
    params.set('beforeId', before.id);
  }
  return request(`/api/chat/messages?${params.toString()}`);
};

export const apiGetCallHistory = async () => request('/api/chat/calls');

export const apiViewOnceMedia = async (messageId) => {
  const headers = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${BASE_URL}/api/chat/view-once`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ messageId }),
    cache: 'no-store',
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `Request failed (${response.status})`);
  }
  const mediaUrl = URL.createObjectURL(await response.blob());
  return { success: true, mediaUrl };
};

// 5. Clear Entire Chat History
export const apiClearChat = async () => {
  return request('/api/chat/messages', {
    method: 'DELETE',
  });
};

// 6. Delete Individual Message
export const apiDeleteMessage = async (messageId) => {
  return request(`/api/chat/messages/${messageId}`, {
    method: 'DELETE',
  });
};

export const apiEditMessage = async (messageId, text) => {
  return request(`/api/chat/messages/${messageId}`, {
    method: 'PUT',
    body: JSON.stringify({ text }),
  });
};

// 7. React to Message
export const apiReactMessage = async (messageId, emoji) => {
  return request(`/api/chat/messages/${messageId}/react`, {
    method: 'POST',
    body: JSON.stringify({ emoji }),
  });
};

export const apiToggleStarMessage = async (messageId) => {
  return request(`/api/chat/messages/${messageId}/star`, { method: 'POST' });
};

export const apiTogglePinnedMessage = async (messageId) => {
  return request(`/api/chat/messages/${messageId}/pin`, { method: 'POST' });
};

// 8. Upload Media File (Camera, Gallery, Audio)
export const apiUploadMedia = async (file, type) => {
  const formData = new FormData();
  formData.append('media', file);
  formData.append('type', type);

  const token = getAuthToken();
  const res = await fetch(`${BASE_URL}/api/chat/upload`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || 'Media upload failed.');
  }
  return data;
};

// 9. Burn Note action
export const apiBurnNoteAction = async (messageId, action) => {
  return request('/api/chat/burn-note', {
    method: 'POST',
    body: JSON.stringify({ messageId, action }),
  });
};

// 10. Update Vibe
export const apiUpdateVibe = async (emoji, text) => {
  return request('/api/chat/vibe', {
    method: 'POST',
    body: JSON.stringify({ emoji, text }),
  });
};

export const apiUpdateNotificationPreferences = async (preferences) => {
  return request('/api/chat/notification-preferences', {
    method: 'PUT',
    body: JSON.stringify(preferences),
  });
};
